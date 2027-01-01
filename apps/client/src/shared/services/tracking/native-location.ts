import { invoke } from '@tauri-apps/api/core'
import { checkPermissions, requestPermissions } from '@tauri-apps/plugin-geolocation'

export interface NativeTrackingHealth {
  unsentCount?: number
  nativeSyncConfigured?: boolean
  nativeDropped?: number
  nativeDuplicates?: number
  nativeSyncing?: boolean
  nativeNeedsAuth?: boolean
  nativeSyncError?: string | null
  lastSyncAt?: number | null
  recordingMode?: 'standard' | 'economy'
  samplingIntervalMs?: number
  batteryUsedMah?: number | null
  location: boolean
  notifications: boolean
  batteryOptimizationsIgnored: boolean
  activityRecognition: boolean
  ownerId?: string | null
  sessionId?: string | null
  sessionStartedAt?: number | null
  storageError?: string | null
  pendingWrites?: number
  damagedRecords?: number
  legacyQueuePreserved?: boolean
  lastSavedTsUtc?: number | null
  oldestPendingTsUtc?: number | null
}

export interface NativeTrackingPosition {
  samplingIntervalMs?: number
  ownerId: string
  sessionId: string
  clientPointId: string
  latitude: number
  longitude: number
  accuracy?: number | null
  altitude?: number | null
  speed?: number | null
  heading?: number | null
  timestamp?: number
  activity?: string | null
  activityConfidence?: number | null
}

export async function ensureLocationPermission(isCurrent: () => boolean, explicit = false) {
  let status = await checkPermissions()

  if (!isCurrent())
    return false

  const granted = () => status.location === 'granted' || status.coarseLocation === 'granted'

  if (status.location === 'prompt' || status.location === 'prompt-with-rationale' || (explicit && !granted()))
    status = await requestPermissions(['location', 'coarseLocation'])

  return granted()
}

export async function requestTrackingPermissions(isCurrent: () => boolean) {
  try {
    const permissions = await invoke<NativeTrackingHealth>('tracking_check_permissions')

    if (!isCurrent() || !permissions)
      return

    if (!permissions.notifications)
      await invoke('tracking_request_notification_permission').catch(() => {})

    if (isCurrent() && permissions.activityRecognition === false)
      await invoke('tracking_request_activity_permission').catch(() => {})

    return permissions.batteryOptimizationsIgnored
  }
  catch (error) {
    console.warn('[Tracking] Ошибка проверки расширенных прав трекинга:', error)
  }
}
