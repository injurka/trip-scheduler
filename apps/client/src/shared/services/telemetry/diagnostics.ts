import type { TrackingStatus } from '../tracking/tracking-types'
import type { DiagnosticDetails } from './reporter'
import { TRACKING_DB_VERSION } from '../tracking/tracking-queue'

interface Snapshot {
  owner: string
  sent: number
  size: number
  nativeError: boolean
  nativeSyncing: boolean
  storageError: boolean
  lastSyncAt: number
}
type Listener = (details: DiagnosticDetails, owner: string) => void
let listener: Listener | undefined
let snapshot: Snapshot | undefined

export function bindDiagnostics(record: Listener) {
  listener = record
  snapshot = undefined

  return () => {
    if (listener === record) {
      listener = undefined
      snapshot = undefined
    }
  }
}

export function recordDiagnostic(details: DiagnosticDetails, owner?: string | null) {
  if (owner && listener) {
    try {
      listener(details, owner)

      if (details.name === 'sync.success' && snapshot?.owner === owner && details.lastSyncAt)
        snapshot.lastSyncAt = details.lastSyncAt
    }
    catch {
      // Telemetry must not interrupt storage or change whether a sync attempt succeeded.
    }
  }
}

function readStatus(status: TrackingStatus, owner: string): Snapshot {
  return {
    owner,
    sent: Date.now(),
    size: status.unsentCount,
    nativeError: !!status.nativeSyncError,
    nativeSyncing: !!status.nativeSyncing,
    storageError: !!status.storageError || !!status.damagedRecords,
    lastSyncAt: status.lastSyncAt ?? 0,
  }
}

function sampleQueue(current: Snapshot, previous: Snapshot | undefined, running: boolean) {
  if (!previous)
    return !!current.size || !!current.lastSyncAt || running

  if (current.size === previous.size)
    return false

  // Polling runs every three seconds. Send edges immediately, sample ongoing growth.
  return !current.size || !previous.size || current.sent - previous.sent >= 60_000
}

function queueData(current: Snapshot) {
  return {
    queueSize: current.size,
    dbVersion: typeof indexedDB === 'undefined' ? undefined : TRACKING_DB_VERSION,
    lastSyncAt: current.lastSyncAt || undefined,
  }
}

function reportNativeChanges(current: Snapshot, previous: Snapshot) {
  if (!previous.nativeSyncing && !previous.nativeError)
    return

  if (previous.nativeError && !previous.nativeSyncing && current.nativeSyncing)
    recordDiagnostic({ ...queueData(current), name: 'sync.retry', code: 'native' }, current.owner)

  if (current.nativeError || current.lastSyncAt <= previous.lastSyncAt)
    return

  recordDiagnostic({ ...queueData(current), name: 'sync.success', code: 'native' }, current.owner)

  if (previous.nativeError)
    recordDiagnostic({ ...queueData(current), name: 'sync.recovered', code: 'native' }, current.owner)
}

function reportChanges(current: Snapshot, previous: Snapshot | undefined, sample: boolean) {
  const { owner, nativeError, storageError } = current
  const data = queueData(current)

  if (sample)
    recordDiagnostic({ ...data, name: 'sync.queue', code: 'gps' }, owner)

  if (nativeError && !previous?.nativeError)
    recordDiagnostic({ ...data, name: 'sync.error', code: 'native' }, owner)

  if (storageError && !previous?.storageError)
    recordDiagnostic({ ...data, name: 'sync.error', code: 'storage' }, owner)

  if (previous)
    reportNativeChanges(current, previous)
}

export function observeTrackingStatus(status: TrackingStatus) {
  const owner = status.ownerId

  if (!listener || !owner) {
    snapshot = undefined

    return
  }

  const previous = snapshot?.owner === owner ? snapshot : undefined
  const current = readStatus(status, owner)
  const sample = sampleQueue(current, previous, status.running)
  reportChanges(current, previous, sample)

  if (!sample && previous) {
    current.sent = previous.sent
    current.size = previous.size
  }

  snapshot = current
}
