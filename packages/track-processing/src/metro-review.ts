import type { ActivityCorrection } from './corrections'
import type { MetroRoute, ReviewPoint } from './metro'
import type { TrackQualityIssue } from './quality'
import { isTrackBreak } from './continuity'
import { haversineM } from './distance'
import { activeMetroRoutes, blocksMetroRoute, isPossibleMetroGap, maxMetroAccuracyM, minMetroDisplacementM, startsAtMetroArrival } from './metro'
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
  arrivalConfirmation?: { delayMs: number, accuracyM: number, offsetM: number }
  continuationKey?: string
  journey?: MetroJourney
  saved?: ActivityCorrection
  readOnly?: boolean
}
export type MetroMatcher = (a: ReviewPoint, b: ReviewPoint) => MetroRoute[]

export const metroArrivalWindowMs = 15_000
const maxWeakArrivalAccuracyM = 60
const maxArrivalDriftM = 30

function conflictingMovement(p: ReviewPoint, allowed?: 'walk' | 'still') {
  return p.localPending || (p.activitySource === 'manual' && p.activity !== 'metro' && p.activity !== allowed)
    || ((p.deviceActivityConfidence ?? 0) >= 70 && ((p.deviceActivity === 'walk' && allowed !== 'walk') || p.deviceActivity === 'bike'))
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
    && a.sessionId === gap.sessionId && b.sessionId === gap.sessionId && !a.localPending && !b.localPending
}

// After a tunnel the first fix can be imprecise. Check only the contiguous
// cluster immediately following it. Never extend the gap to the later fix.
function confirmArrival(ordered: ReviewPoint[], index: number, corrections: ActivityCorrection[]) {
  const arrival = ordered[index]
  if (arrival.accuracy == null || arrival.accuracy <= maxMetroAccuracyM || arrival.accuracy > maxWeakArrivalAccuracyM)
    return

  for (let i = index; i < ordered.length; i++) {
    const p = ordered[i]
    const delayMs = p.tsUtc - arrival.tsUtc
    const offsetM = haversineM(arrival.lat, arrival.lng, p.lat, p.lng)
    if (delayMs > metroArrivalWindowMs || offsetM > maxArrivalDriftM || p.sessionId !== arrival.sessionId
      || p.tsUtc === ordered[i + 1]?.tsUtc || p.accuracy == null || p.accuracy < 0 || p.accuracy > maxWeakArrivalAccuracyM
      || conflictingMovement(p, 'still') || (p.speed ?? 0) > 5
      || (i > index && isTrackBreak(ordered[i - 1], p))) {
      return
    }
    if (p.accuracy > maxMetroAccuracyM)
      continue
    if (corrections.some(c => c.sessionId === arrival.sessionId && c.startedAt <= p.tsUtc && c.endedAt >= arrival.tsUtc
      && (c.geometryAction || (c.activity !== 'still' && c.activity !== 'metro')))) {
      return
    }
    return {
      fix: { ...arrival, lat: p.lat, lng: p.lng, accuracy: p.accuracy },
      evidence: { delayMs, accuracyM: p.accuracy, offsetM },
    }
  }
}

function platformStop(ordered: ReviewPoint[], from: number, to: number, corrections: ActivityCorrection[], current: MetroReview) {
  const a = ordered[from]
  const b = ordered[from + 1]
  const exit = ordered[to + 1]
  if (ordered[to].tsUtc - b.tsUtc > 90_000 || exit.sessionId !== a.sessionId)
    return false

  // A walk before boarding or after alighting says nothing about the ride.
  const approach = a.activity === 'walk' && corrections.some(c => c.sessionId === a.sessionId && !c.geometryAction
    && c.activity === 'walk' && c.startedAt < a.tsUtc && c.endedAt === a.tsUtc)
  const leaving = exit.activity === 'walk' && corrections.some(c => c.sessionId === a.sessionId && c.activity === 'walk'
    && startsAtMetroArrival(c, exit.tsUtc))
  if (conflictingMovement(a, approach ? 'walk' : undefined) || conflictingMovement(exit, leaving ? 'walk' : undefined))
    return false

  // Include edits between platform fixes, even if no sample falls inside.
  if (corrections.some(c => c.sessionId === a.sessionId && c.startedAt <= ordered[to].tsUtc && c.endedAt >= b.tsUtc
    && (c.geometryAction || (c.activity !== 'metro' && c.activity !== 'still')))) {
    return false
  }

  const confirmedUntil = current.arrivalConfirmation && b.tsUtc + current.arrivalConfirmation.delayMs
  for (let i = from + 1; i <= to; i++) {
    const p = ordered[i]
    if (p.sessionId !== a.sessionId || conflictingMovement(p, 'still')
      || ((p.accuracy ?? Infinity) > maxMetroAccuracyM && (confirmedUntil == null || p.tsUtc > confirmedUntil))
      || (i > from + 1 && isTrackBreak(ordered[i - 1], p))
      || haversineM(p.lat, p.lng, b.lat, b.lng) > 100) {
      return false
    }
  }
  return true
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

    const current = result.get(ordered[from].tsUtc)!
    if (!platformStop(ordered, from, to, corrections, current))
      continue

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
  return ![a, b].some(p => conflictingMovement(p)) && corrections.some(c => !c.geometryAction && !c.metroRoute && c.activity === 'metro'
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
    const confirmation = confirmArrival(ordered, index + 1, corrections)
    const arrivalConfirmation = confirmation?.evidence

    // A confirmed path is a snapshot. Later edits beyond the gap may
    // remove corroboration, but the saved leg must remain undoable.
    if (correction) {
      anchors.push(index)
      result.set(a.tsUtc, { routes: [correction.metroRoute], supported: true, saved: correction, arrivalConfirmation })
      continue
    }

    if (!match || corrections.some(c => blocksMetroRoute(c, gap)))
      continue

    const arrival = confirmation?.fix ?? b
    if (!isPossibleMetroGap(a, arrival) || (confirmation && haversineM(a.lat, a.lng, b.lat, b.lng) < minMetroDisplacementM))
      continue

    const routes = match(a, arrival)

    if (!routes.length)
      continue

    result.set(a.tsUtc, { routes, arrivalConfirmation, supported: supportedByLabel(a, b, corrections) })
    anchors.push(index)
  }

  matchContinuations(ordered, anchors, result, corrections)

  return result
}
