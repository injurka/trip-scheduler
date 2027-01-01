import type { ActivityCorrection } from './corrections'
import type { TrackPoint, TrackSegment } from './index'
import type { MetroMatcher } from './metro-review'
import { annotateTrackPoints } from './corrections'
import { summarizeTrackReview } from './day-review'
import { measuredTotals } from './metrics'
import { activeMetroRoutes } from './metro'
import { recordingQuality } from './quality'

/** Input is a single ordered calendar day. Estimates never replace observations or fill gaps in quality. */
export function summarizeRecordedDay(
  dayUtc: string,
  raw: TrackPoint[],
  segments: TrackSegment[],
  corrections: ActivityCorrection[],
  match?: MetroMatcher,
) {
  const restored = activeMetroRoutes(raw, corrections)
  const quality = recordingQuality(raw)
  const review = summarizeTrackReview(annotateTrackPoints(raw, segments, corrections), quality.issues, corrections, match)
  return {
    dayUtc,
    ...measuredTotals(segments),
    estimatedMetroDistanceM: restored.reduce((sum, c) => sum + c.metroRoute.distanceM, 0),
    estimatedMetroDurationMs: restored.reduce((sum, c) => sum + c.endedAt - c.startedAt, 0),
    gapDurationMs: quality.gapDurationMs,
    firstPointTs: raw[0]?.tsUtc ?? null,
    lastPointTs: raw.at(-1)?.tsUtc ?? null,
    hasData: raw.length > 0,
    review,
  }
}
