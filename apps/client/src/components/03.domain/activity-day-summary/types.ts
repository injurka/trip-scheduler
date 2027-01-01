import type { TrackReviewSummary } from '@limiteddissolve/track-processing'
import type { ActivityType } from '~/shared/services/tracking/geotrack-client'

export type { ActivityType }

export interface ActivityBreakdownItem {
  activity: ActivityType
  distanceM: number
  durationMs: number
  segmentCount: number
}

export interface DaySummary {
  dayUtc: string
  review?: TrackReviewSummary
  totalDistanceM: number
  totalDurationMs: number
  movingDurationMs?: number
  gapDurationMs?: number
  estimatedMetroDistanceM?: number
  estimatedMetroDurationMs?: number
  byActivity: ActivityBreakdownItem[]
  firstPointTs: number | null
  lastPointTs: number | null
  hasData: boolean
}
