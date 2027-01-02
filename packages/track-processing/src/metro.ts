import type { ActivityCorrection } from './corrections'
import type { TrackActivityType } from './index'
import { isTrackBreak } from './continuity'
import { haversineM } from './distance'
import { isRecordingBreak } from './quality'

export type MetroPosition = [number, number]

/** Snapshot of a confirmed estimate, never a synthetic GPS fix. */
export interface MetroRoute {
  key: string
  lines: string[]
  stations: string[]
  via?: string
  stops: number
  minutes: number
  source: 'osm' | 'gtfs' | 'stations'
  distanceM: number
  geometry: MetroPosition[]
}

export interface ReviewPoint {
  sessionId: string
  tsUtc: number
  lat: number
  lng: number
  accuracy?: number | null
  speed?: number | null
  samplingIntervalMs?: number | null
  activity: TrackActivityType
  activitySource?: 'manual' | 'automatic'
  deviceActivity?: string | null
  deviceActivityConfidence?: number | null
  localPending?: boolean
}

export const maxMetroPauseMs = 60 * 60_000
export const maxMetroAccuracyM = 35
export const minMetroDisplacementM = 300

export function isPossibleMetroGap(a: ReviewPoint, b: ReviewPoint): boolean {
  const duration = b.tsUtc - a.tsUtc
  return a.sessionId === b.sessionId && isRecordingBreak(a, b)
    && duration >= 45_000 && duration <= maxMetroPauseMs
    && a.accuracy != null && a.accuracy >= 0 && a.accuracy <= maxMetroAccuracyM
    && b.accuracy != null && b.accuracy >= 0 && b.accuracy <= maxMetroAccuracyM
    && !a.localPending && !b.localPending
    && haversineM(a.lat, a.lng, b.lat, b.lng) >= minMetroDisplacementM
}

type Interval = Pick<ActivityCorrection, 'sessionId' | 'startedAt' | 'endedAt'>

// Older range editors truncated both bounds to seconds. Only recognise a
// range that continues past this exact arrival. Never shift a stored edit.
export function startsAtMetroArrival(c: ActivityCorrection, arrival: number) {
  return !c.geometryAction && c.endedAt > arrival && (c.startedAt === arrival
    || (c.startedAt === Math.floor(arrival / 1000) * 1000 && c.endedAt % 1000 === 0))
}

export function blocksMetroRoute(c: ActivityCorrection, gap: Interval) {
  if (c.sessionId !== gap.sessionId)
    return false
  if (c.geometryAction)
    return c.startedAt <= gap.endedAt && c.endedAt >= gap.startedAt
  return c.activity !== 'metro' && c.startedAt < gap.endedAt && c.endedAt > gap.startedAt
    && !startsAtMetroArrival(c, gap.endedAt)
}

export type ConfirmedMetroRoute = ActivityCorrection & { metroRoute: MetroRoute }

/**
 * A later sync, correction or deleted anchor can invalidate a previous gap.
 * A different recording in the interval is also real coverage, so never count it twice.
 */
export function activeMetroRoutes(points: readonly Pick<ReviewPoint, 'tsUtc' | 'sessionId' | 'samplingIntervalMs'>[], corrections: readonly ActivityCorrection[] = []) {
  if (!corrections.some(c => c.metroRoute))
    return []
  const ordered = [...points].sort((a, b) => a.tsUtc - b.tsUtc)
  const index = new Map(ordered.map((p, i) => [p.tsUtc, i]))
  const valid = new Map<number, ConfirmedMetroRoute>()
  for (const c of corrections) {
    if (!c.metroRoute || c.activity !== 'metro')
      continue
    const i = index.get(c.startedAt)
    if (i == null || index.get(c.endedAt) !== i + 1 || ordered[i - 1]?.tsUtc === c.startedAt)
      continue
    const a = ordered[i]
    const b = ordered[i + 1]
    if (a.sessionId !== c.sessionId || b.sessionId !== c.sessionId || !isRecordingBreak(a, b))
      continue
    if (corrections.some(other => blocksMetroRoute(other, c)))
      continue
    const prior = valid.get(c.startedAt)
    if (!prior || prior.createdAt < c.createdAt || (prior.createdAt === c.createdAt && prior.id < c.id))
      valid.set(c.startedAt, { ...c, metroRoute: c.metroRoute })
  }
  return [...valid.values()].sort((a, b) => a.startedAt - b.startedAt)
}

// Use sustained motion on either side, not the bearing of a single noisy fix.
function reversesCourse(points: ReviewPoint[], index: number, direction: -1 | 1, left: ReviewPoint, right: ReviewPoint) {
  const anchor = points[index]
  const scale = Math.cos(anchor.lat * Math.PI / 180)
  const dx = (right.lng - left.lng) * scale
  const dy = right.lat - left.lat
  for (let i = index + direction; i >= 0 && i < points.length; i += direction) {
    const p = points[i]
    if (p.activity !== anchor.activity || p.sessionId !== anchor.sessionId || Math.abs(anchor.tsUtc - p.tsUtc) > 20_000)
      break
    if (haversineM(anchor.lat, anchor.lng, p.lat, p.lng) < Math.max(20, (p.accuracy ?? 12) + (anchor.accuracy ?? 12)))
      continue
    const x = direction * (p.lng - anchor.lng) * scale
    const y = direction * (p.lat - anchor.lat)
    return dx * x + dy * y < -0.4 * Math.hypot(dx, dy) * Math.hypot(x, y)
  }
  return false
}

// Give a confirmed journey the same weight as a manual label for this
// review only. Never change the recorded fixes, exports or distance totals.
function metroBoundaries(points: ReviewPoint[], routes: readonly ConfirmedMetroRoute[]) {
  const entries = new Map<number, MetroRoute>()
  const exits = new Map<number, MetroRoute>()
  for (const c of routes) {
    if (c.sessionId === points[0]?.sessionId) {
      entries.set(c.startedAt, c.metroRoute)
      exits.set(c.endedAt, c.metroRoute)
    }
  }
  if (!entries.size)
    return { points, entries, exits }

  const marked = points.map((p) => {
    if (!(entries.has(p.tsUtc) || exits.has(p.tsUtc)) || p.activitySource === 'manual'
      || !['vehicle', 'rail', 'unknown'].includes(p.activity)) {
      return p
    }
    return { ...p, activity: 'metro' as const, activitySource: 'manual' as const }
  })
  return { points: marked, entries, exits }
}

function differentMetroDirections(previous?: MetroRoute, next?: MetroRoute) {
  if (!previous || !next)
    return false
  const [from, , , direction] = previous.key.split('|').at(-1)!.split('/')
  const [to, , , nextDirection] = next.key.split('|')[0].split('/')
  return from !== to || direction !== nextDirection
}

/** Inference is limited to short, unedited runs bracketed by the same activity. */
export function activityBridges(raw: ReviewPoint[], routes: readonly ConfirmedMetroRoute[] = []) {
  const { points, entries, exits } = metroBoundaries(raw, routes)
  const found: (Interval & { activity: TrackActivityType, previous: TrackActivityType })[] = []
  let i = 1
  while (i < points.length - 1) {
    const left = points[i - 1]
    const first = points[i]
    const kind = left.activity
    const metro = kind === 'metro'
    const canBridge = (p: ReviewPoint) => p.activitySource !== 'manual' && (p.activity === 'unknown'
      || (metro && (p.activity === 'vehicle' || p.activity === 'rail')))
    if (kind === 'unknown' || kind === 'still' || !canBridge(first)) {
      i++
      continue
    }
    const start = i
    while (i < points.length && canBridge(points[i]))
      i++
    const right = points[i]
    if (!right || right.activity !== kind)
      continue
    if (i - start < 2 && !(metro && left.activitySource === 'manual' && right.activitySource === 'manual'))
      continue
    if (metro && differentMetroDirections(exits.get(left.tsUtc), entries.get(right.tsUtc)))
      continue
    const seconds = (right.tsUtc - left.tsUtc) / 1000
    if (seconds < 4 || seconds > (metro ? 180 : kind === 'walk' || kind === 'bike' ? 45 : 90))
      continue
    const span = points.slice(start - 1, i + 1)
    if (span.some((p, k) => p.localPending || p.sessionId !== left.sessionId
      || (k > 0 && isTrackBreak(span[k - 1], p))
      || ((p.deviceActivityConfidence ?? 0) >= 70 && (p.deviceActivity === 'still'
        || (p.deviceActivity === 'walk' && kind !== 'walk') || (p.deviceActivity === 'bike' && kind !== 'bike'))))) {
      continue
    }
    const net = haversineM(left.lat, left.lng, right.lat, right.lng)
    const maxSpeed = kind === 'walk' ? 2.7 : kind === 'bike' ? 13 : metro ? 35 : 80
    let path = 0
    let invalid = false
    for (let j = 1; j < span.length; j++) {
      const p = span[j]
      const prev = span[j - 1]
      const step = haversineM(prev.lat, prev.lng, p.lat, p.lng)
      path += step
      if (step > maxSpeed * (p.tsUtc - prev.tsUtc) / 1000 + (p.accuracy ?? 15) + (prev.accuracy ?? 15))
        invalid = true
    }
    if (invalid || net < Math.max(10, seconds * (metro ? 2 : 0.4)) || net > seconds * maxSpeed || path > net * 1.75 + 20)
      continue
    if (reversesCourse(points, start - 1, -1, left, right) || reversesCourse(points, i, 1, left, right))
      continue
    found.push({ sessionId: left.sessionId, startedAt: left.tsUtc, endedAt: right.tsUtc, activity: kind, previous: first.activity })
  }
  return found
}
