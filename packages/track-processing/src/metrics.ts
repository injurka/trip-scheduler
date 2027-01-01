import type { TrackActivityType, TrackSegment } from './index'
import type { DisplayTrackPoint } from './stays'
import { isTrackBreak } from './continuity'
import { haversineM } from './distance'

/** Keep the arrival/departure edge at a stop. A live activity guess alone cannot erase a measured edge. */
export function measuredStepM(a: DisplayTrackPoint, b: DisplayTrackPoint) {
  if (b.tsUtc <= a.tsUtc || (a.stop && b.stop) || isTrackBreak(a, b))
    return 0
  return haversineM(a.lat, a.lng, b.lat, b.lng)
}

export function confirmedMovementMs(item: { activity: TrackActivityType, durationMs: number }) {
  return item.activity === 'still' || item.activity === 'unknown' ? 0 : Math.max(0, item.durationMs)
}

/** Only measured segments enter these totals. Estimated journeys have a separate ledger. */
export function measuredTotals(segments: readonly TrackSegment[]) {
  const totals = new Map<TrackActivityType, { distanceM: number, durationMs: number, segmentCount: number }>()
  for (const { activity, features } of segments) {
    const row = totals.get(activity) ?? { distanceM: 0, durationMs: 0, segmentCount: 0 }
    row.distanceM += activity === 'still' ? 0 : Math.max(0, features.distanceM)
    row.durationMs += Math.max(0, features.durationMs)
    row.segmentCount++
    totals.set(activity, row)
  }
  const byActivity = Array.from(totals, ([activity, values]) => ({ activity, ...values })).sort((a, b) => b.distanceM - a.distanceM)
  return {
    byActivity,
    totalDistanceM: byActivity.reduce((sum, row) => sum + row.distanceM, 0),
    totalDurationMs: byActivity.reduce((sum, row) => sum + row.durationMs, 0),
    movingDurationMs: byActivity.reduce((sum, row) => sum + confirmedMovementMs(row), 0),
  }
}
