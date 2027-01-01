import type { TrackPoint } from '~/shared/services/tracking/tracking-types'
import { processDayTrack, summarizeRecordedDay } from '@limiteddissolve/track-processing'

export interface PendingReviewRequest {
  day: string
  points: TrackPoint[]
}

// A partial journal can explain pauses, but can't establish a route through missing server fixes.
globalThis.onmessage = ({ data: { day, points } }: MessageEvent<PendingReviewRequest>) => {
  globalThis.postMessage(summarizeRecordedDay(
    day,
    points,
    processDayTrack(points),
    [],
  ))
}
