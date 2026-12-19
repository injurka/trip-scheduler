import type { TrackActivityType } from '@limiteddissolve/track-processing'

export type ActivityType = TrackActivityType

export interface TrackPoint {
  samplingIntervalMs?: number | null
  localPending?: boolean
  clientPointId: string
  tsUtc: number
  lat: number
  lng: number
  altitude: number | null
  accuracy: number | null
  speed: number | null
  bearing: number | null
  activity: ActivityType
  activityConfidence: number
  sessionId: string
  /** Активность по системному Activity Recognition (Android), не выводимая из GPS. */
  deviceActivity?: ActivityType | null
  /** Уверенность Activity Recognition, 0..100. */
  deviceActivityConfidence?: number | null
}

export interface TrackingTelemetry {
  speedKmh: number | null
  accuracyM: number | null
  distanceM: number
  durationMs: number
  activity: ActivityType
  lat: number | null
  lng: number | null
}

export interface TrackingStatus {
  permissionDenied?: boolean
  nativeSyncing?: boolean
  nativeDropped?: number
  nativeDuplicates?: number
  nativeSyncError?: string | null
  recordingMode?: 'standard' | 'economy'
  samplingIntervalMs?: number
  batteryUsedMah?: number | null
  ownerId?: string | null
  storageError?: string | null
  pendingWrites?: number
  damagedRecords?: number
  lastSavedTsUtc?: number | null
  lastSyncAt?: number | null
  legacyQueuePreserved?: boolean
  running: boolean
  transitioning?: boolean
  unsentCount: number
  network: 'wifi' | 'cellular' | 'offline' | 'other'
  lastFixTsUtc: number | null
  batteryIgnored: boolean | null
  telemetry?: TrackingTelemetry
  error?: string | null
}

export const TRACK_ACTIVITIES: ActivityType[] = ['still', 'walk', 'bike', 'vehicle', 'rail', 'unknown']
