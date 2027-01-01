import type { ActivityCorrection } from './corrections'
import type { MetroRoute, ReviewPoint } from './metro'
import type { TrackQualityIssue } from './quality'
import { isTrackBreak } from './continuity'
import { haversineM } from './distance'
import { activeMetroRoutes, blocksMetroRoute, isPossibleMetroGap } from './metro'
import { upperTimeIndex } from './time-index'

export interface MetroJourney {
  legs: { issue: TrackQualityIssue, route: MetroRoute, correctionId?: string }[]
  stations: string[]
  stops: number
  distanceM: number
  gapDurationMs: number
}

export interface MetroReview {
  routes: MetroRoute[]
  supported: boolean
  continuationKey?: string
  journey?: MetroJourney
  saved?: ActivityCorrection
  readOnly?: boolean
}
export type MetroMatcher = (a: ReviewPoint, b: ReviewPoint) => MetroRoute[]

function conflictingMovement(p: ReviewPoint) {
  return p.localPending || (p.activitySource === 'manual' && p.activity !== 'metro')
    || ((p.deviceActivityConfidence ?? 0) >= 70 && (p.deviceActivity === 'walk' || p.deviceActivity === 'bike'))
    || (p.speed != null && p.speed > 35)
}

function continuesLine(r: MetroRoute, s: MetroRoute) {
  if (r.lines.length !== 1 || s.lines.length !== 1 || r.lines[0] !== s.lines[0])
    return false

  const [line, , last, direction] = r.key.split('/')
  const [nextLine, first, , nextDirection] = s.key.split('/')

  return Boolean(line && last && direction) && line === nextLine && last === first && direction === nextDirection
    && !r.stations.slice(0, -1).some(name => s.stations.includes(name))
}

function validAnchors(ordered: ReviewPoint[], i: number, gap: TrackQualityIssue) {
  const a = ordered[i]
  const b = ordered[i + 1]

  return a?.tsUtc === gap.startedAt && b?.tsUtc === gap.endedAt
    && ordered[i - 1]?.tsUtc !== a.tsUtc && ordered[i + 2]?.tsUtc !== b.tsUtc
    && a.sessionId === gap.sessionId && isPossibleMetroGap(a, b)
}

function platformStop(ordered: ReviewPoint[], from: number, to: number) {
  const a = ordered[from]
  const b = ordered[from + 1]

  if (ordered[to].tsUtc - b.tsUtc > 90_000 || ordered[to + 1].sessionId !== a.sessionId
    || conflictingMovement(a) || conflictingMovement(ordered[to + 1])) {
    return false
  }

  return ordered.slice(from + 1, to + 1).every((p, k, platform) => p.sessionId === a.sessionId && !conflictingMovement(p)
    && (p.accuracy ?? Infinity) <= 35 && (!k || !isTrackBreak(platform[k - 1], p)) && haversineM(
    p.lat,
    p.lng,
    b.lat,
    b.lng,
  ) <= 100)
}

// GPS may briefly return for several readings at a platform. A walk, long wait,
// reversal or conflicting neighbours all leave the choice with the user.
function matchContinuations(ordered: ReviewPoint[], anchors: number[], result: Map<number, MetroReview>, corrections: ActivityCorrection[]) {
  const links = new Set<number>()
  const continuations = new Map<MetroReview, Set<MetroRoute>>()
  anchors.sort((a, b) => a - b)

  for (let i = 1; i < anchors.length; i++) {
    const from = anchors[i - 1]
    const to = anchors[i]

    if (!platformStop(ordered, from, to))
      continue
    // Include edits between platform fixes, even if an edit does not cover a sampled timestamp.
    if (corrections.some(c => c.sessionId === ordered[from].sessionId && (c.geometryAction || c.activity !== 'metro')
      && c.startedAt <= ordered[to].tsUtc && c.endedAt >= ordered[from + 1].tsUtc)) {
      continue
    }

    const current = result.get(ordered[from].tsUtc)!
    const next = result.get(ordered[to].tsUtc)!
    const fits = current.routes.flatMap(r => next.routes.filter(s => continuesLine(r, s)).map(s => ({ r, s })))

    if (fits.length !== 1)
      continue

    links.add(to)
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

  // Keep every original interval. Group only unambiguous chains, never infer a line
  // through an intermediate fix that disagrees with one of its neighbours.
  let chain: number[] = []
  const flush = () => {
    if (chain.length < 2)
      return
    const legs = chain.map((i) => {
      const { sessionId, tsUtc } = ordered[i]
      const item = result.get(tsUtc)!
      const issue: TrackQualityIssue = { sessionId, startedAt: tsUtc, endedAt: ordered[i + 1].tsUtc, points: 0, kind: 'pause' }
      return { issue, route: item.routes[0], correctionId: item.saved?.id }
    })
    const stations = legs.flatMap(({ route }, i) => i ? route.stations.slice(1) : route.stations)
    if (new Set(stations).size !== stations.length)
      return
    const journey: MetroJourney = {
      legs,
      stations,
      stops: legs.reduce((sum, leg) => sum + leg.route.stops, 0),
      distanceM: legs.reduce((sum, leg) => sum + leg.route.distanceM, 0),
      gapDurationMs: legs.reduce((sum, { issue }) => sum + issue.endedAt - issue.startedAt, 0),
    }
    for (const i of chain)
      result.get(ordered[i].tsUtc)!.journey = journey
  }

  for (const i of anchors) {
    const item = result.get(ordered[i].tsUtc)!
    const prev = chain.length ? result.get(ordered[chain.at(-1)!].tsUtc) : undefined
    const agreed = continuations.get(item)?.size === 1
    if (!agreed || !prev || !links.has(i) || Boolean(prev.saved) !== Boolean(item.saved)
      || !continuesLine(prev.routes[0], item.routes[0])) {
      flush()
      chain = []
    }
    if (agreed)
      chain.push(i)
  }
  flush()
}

function supportedByLabel(a: ReviewPoint, b: ReviewPoint, corrections: ActivityCorrection[]) {
  return ![a, b].some(conflictingMovement) && corrections.some(c => !c.geometryAction && !c.metroRoute && c.activity === 'metro'
    && c.sessionId === a.sessionId && c.startedAt <= b.tsUtc && c.endedAt >= a.tsUtc)
}

export function reviewMetroGaps(
  raw: ReviewPoint[],
  issues: TrackQualityIssue[],
  corrections: ActivityCorrection[],
  match?: MetroMatcher,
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

  matchContinuations(ordered, anchors, result, corrections)

  return result
}
