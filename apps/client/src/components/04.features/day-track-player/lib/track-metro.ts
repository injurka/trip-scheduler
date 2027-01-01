import type { ActivityCorrection, MetroPosition, MetroRoute, TrackQualityIssue } from '@limiteddissolve/track-processing'
import type { DayData, DayPoint, RenderSegment } from '../models/types'
import { activeMetroRoutes, blocksMetroRoute, haversineM, isPossibleMetroGap, isRecordingBreak } from '@limiteddissolve/track-processing'
import { upperTimeIndex } from './track-time-window'

export interface MetroReview {
  routes: MetroRoute[]
  supported: boolean
  continuationKey?: string
  saved?: ActivityCorrection
  readOnly?: boolean
}
type Match = (a: DayPoint, b: DayPoint) => MetroRoute[]

function conflictingMovement(p: DayPoint) {
  return p.localPending || (p.activitySource === 'manual' && p.activity !== 'metro')
    || ((p.deviceActivityConfidence ?? 0) >= 70 && (p.deviceActivity === 'walk' || p.deviceActivity === 'bike'))
    || (p.speed != null && p.speed > 35)
}

function continuesLine(r: MetroRoute, s: MetroRoute) {
  if (r.lines.length !== 1 || s.lines.length !== 1)
    return false

  const [line, , last, direction] = r.key.split('/')
  const [nextLine, first, , nextDirection] = s.key.split('/')

  return line === nextLine && last === first && direction === nextDirection
    && !r.stations.slice(0, -1).some(name => s.stations.includes(name))
}

function validAnchors(ordered: DayPoint[], i: number, gap: TrackQualityIssue) {
  const a = ordered[i]
  const b = ordered[i + 1]

  return a?.tsUtc === gap.startedAt && b?.tsUtc === gap.endedAt
    && ordered[i - 1]?.tsUtc !== a.tsUtc && ordered[i + 2]?.tsUtc !== b.tsUtc
    && a.sessionId === gap.sessionId && isPossibleMetroGap(a, b)
}

function platformStop(ordered: DayPoint[], from: number, to: number) {
  const a = ordered[from]
  const b = ordered[from + 1]

  if (ordered[to].tsUtc - b.tsUtc > 90_000 || ordered[to + 1].sessionId !== a.sessionId
    || conflictingMovement(a) || conflictingMovement(ordered[to + 1])) {
    return false
  }

  return ordered.slice(from + 1, to + 1).every((p, k, platform) => p.sessionId === a.sessionId && !conflictingMovement(p)
    && (!k || !isRecordingBreak(platform[k - 1], p)) && haversineM(
    p.lat,
    p.lng,
    b.lat,
    b.lng,
  ) <= 100)
}

// GPS may briefly return for several readings at a platform. A walk, long wait,
// reversal or conflicting neighbours all leave the choice with the user.
function matchContinuations(ordered: DayPoint[], anchors: number[], result: Map<number, MetroReview>) {
  const continuations = new Map<MetroReview, Set<MetroRoute>>()
  anchors.sort((a, b) => a - b)

  for (let i = 1; i < anchors.length; i++) {
    const from = anchors[i - 1]
    const to = anchors[i]

    if (!platformStop(ordered, from, to))
      continue

    const current = result.get(ordered[from].tsUtc)!
    const next = result.get(ordered[to].tsUtc)!
    const fits = current.routes.flatMap(r => next.routes.filter(s => continuesLine(r, s)).map(s => ({ r, s })))

    if (fits.length !== 1)
      continue

    for (const [item, pick] of [[current, fits[0].r], [next, fits[0].s]] as const) {
      const choices = continuations.get(item) ?? new Set<MetroRoute>()
      choices.add(pick)
      continuations.set(item, choices)
    }
  }

  for (const [item, choices] of continuations) {
    if (choices.size !== 1 || item.saved)
      continue

    const [pick] = choices
    item.routes = [pick, ...item.routes.filter(r => r !== pick)]
    item.continuationKey = pick.key
    item.supported = true
  }
}

function supportedByLabel(a: DayPoint, b: DayPoint, corrections: ActivityCorrection[]) {
  return ![a, b].some(conflictingMovement) && corrections.some(c => !c.geometryAction && !c.metroRoute && c.activity === 'metro'
    && c.sessionId === a.sessionId && c.startedAt <= b.tsUtc && c.endedAt >= a.tsUtc)
}

export function reviewMetroGaps(
  raw: DayPoint[],
  issues: TrackQualityIssue[],
  corrections: ActivityCorrection[],
  match?: Match,
) {
  const result = new Map<number, MetroReview>()
  const pauses = issues.filter(p => p.kind === 'pause' && !p.positionJump)

  if (!pauses.length)
    return result

  const ordered = [...raw].sort((a, b) => a.tsUtc - b.tsUtc)
  const saved = new Map(activeMetroRoutes(ordered, corrections).map(c => [c.startedAt, c]))
  const anchors: number[] = []

  for (const gap of pauses) {
    const index = upperTimeIndex(ordered, gap.startedAt) - 1

    if (!validAnchors(ordered, index, gap))
      continue

    const a = ordered[index]
    const b = ordered[index + 1]
    const correction = saved.get(a.tsUtc)

    if (correction) {
      anchors.push(index)
      result.set(a.tsUtc, { routes: [correction.metroRoute], supported: true, saved: correction })
      continue
    }

    if (!match || corrections.some(c => blocksMetroRoute(c, gap)))
      continue

    const routes = match(a, b)

    if (!routes.length)
      continue

    result.set(a.tsUtc, { routes, supported: supportedByLabel(a, b, corrections) })
    anchors.push(index)
  }

  matchContinuations(ordered, anchors, result)

  return result
}

export function metroRenderSegments(data: DayData): RenderSegment[] {
  if (data.isOriginal)
    return []

  const raw = data.rawPoints ?? data.points
  const routes = data.publicMetroRoutes ?? activeMetroRoutes(raw, data.corrections)

  if (!routes.length)
    return []

  const fixes = new Map(raw.map(p => [p.tsUtc, p]))

  return routes.flatMap(({ sessionId, startedAt: t0, endedAt: t1, metroRoute }) => {
    const a = fixes.get(t0)
    const b = fixes.get(t1)

    if (!a || !b || a.sessionId !== sessionId || b.sessionId !== sessionId)
      return []

    const path: MetroPosition[] = [[a.lng, a.lat], ...metroRoute.geometry, [b.lng, b.lat]]
    const cumulative = [0]

    for (let i = 1; i < path.length; i++) {
      const prev = path[i - 1]
      cumulative.push(cumulative[i - 1] + haversineM(
        prev[1],
        prev[0],
        path[i][1],
        path[i][0],
      ))
    }

    const total = cumulative.at(-1)!

    if (!total)
      return []

    const points = path.flatMap(([lng, lat], i) =>
      i && cumulative[i] === cumulative[i - 1] ? [] : [{ lng, lat, tsUtc: t0 + (t1 - t0) * (cumulative[i] / total) }])

    return [{
      t0,
      t1,
      activity: 'metro' as const,
      points,
      metroRoute,
      sessionId,
    }]
  })
}
