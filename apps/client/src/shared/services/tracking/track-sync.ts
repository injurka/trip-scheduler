import type { TrackPoint } from './geotrack-client'
import { getErrorStatus } from '@injurka/type-utils'
import { isRecordedTrackActivity } from '@limiteddissolve/track-processing'
import { watch } from 'vue'
import { isAppOnline, useConnectivity } from '~/shared/lib/connectivity'
import { isMobileApp } from '~/shared/lib/env'
import { recordDiagnostic } from '~/shared/services/telemetry/diagnostics'
import { trpc } from '~/shared/services/trpc/trpc.service'
import { useAuthStore } from '~/shared/store/auth.store'
import { useTrackingStore } from '~/shared/store/tracking.store'
import { geotrack, parseTrackPoint } from './geotrack-client'
import { ensureNativeTrackingSync } from './native-sync'
import { notifyQueueChange } from './queue-events'
import { invalidateSummaries } from './summary-events'
import { trackingOwner } from './tracking-owner'

/**
 * Синк-воркер: выгружает несинхронизированные точки из локального/нативного буфера
 * батчами через tRPC tracking.ingestBatch (идемпотентно по clientPointId).
 */

const BATCH_SIZE = 500
const MAX_BATCHES_PER_RUN = 20
const INTERVAL_IDLE_MS = 60_000 // 1 мин периодический опрос

class PartialSyncError extends Error {}

let timer: ReturnType<typeof setInterval> | null = null
let disconnect: (() => void) | null = null
let upload: AbortController | null = null
let activeSync: Promise<number> | null = null

function normalizeFiniteValue(value: number | null, allowNegative: boolean): number | null {
  if (value == null || !Number.isFinite(value))
    return null

  if (!allowNegative && value < 0)
    return null

  return value
}

function normalizeConfidence(value: number): number {
  if (value > 0 && value <= 1)
    return Math.round(value * 100)

  return Math.round(Math.min(100, Math.max(0, value || 0)))
}

function toTrackingInput(point: TrackPoint) {
  const bearing = normalizeFiniteValue(point.bearing, true)
  const deviceConfidence = point.deviceActivityConfidence

  return {
    samplingIntervalMs: point.samplingIntervalMs ?? undefined,
    clientPointId: point.clientPointId,
    sessionId: point.sessionId,
    tsUtc: Math.round(point.tsUtc),
    lat: point.lat,
    lng: point.lng,
    altitude: normalizeFiniteValue(point.altitude, true),
    accuracy: normalizeFiniteValue(point.accuracy, false),
    speed: normalizeFiniteValue(point.speed, false),
    bearing: bearing == null ? null : (((bearing % 360) + 360) % 360),
    activity: isRecordedTrackActivity(point.activity) ? point.activity : 'unknown',
    activityConfidence: normalizeConfidence(point.activityConfidence),
    // Preserve device activity evidence separately from GPS classification.
    deviceActivity: point.deviceActivity && isRecordedTrackActivity(point.deviceActivity) ? point.deviceActivity : null,
    deviceActivityConfidence: deviceConfidence == null
      ? null
      : Math.round(Math.min(100, Math.max(0, deviceConfidence))),
  }
}

function validatedPoints(raw: unknown[]): TrackPoint[] {
  const points = raw.map(parseTrackPoint)

  if (points.includes(null))
    throw new Error('В очереди есть некорректные GPS-точки. Они сохранены и не удалены.')

  return points as TrackPoint[]
}

function authenticatedOwner(): string | null {
  const auth = useAuthStore()
  const ownerId = trackingOwner()

  return auth.isAuthenticated && ownerId === auth.user?.id ? ownerId : null
}

async function sendBatch(raw: unknown[], ownerId: string, signal: AbortSignal) {
  const points = validatedPoints(raw)

  const result = await trpc.tracking.ingestBatch.mutate({
    ownerId,
    points: points.map(toTrackingInput),
  }, { signal })

  const acceptedSet = new Set(result.accepted)
  const syncedIds = points.filter(p => acceptedSet.has(p.clientPointId)).map(p => p.clientPointId)

  const skipped = new Set(result.dropped ?? [])
  const stored = syncedIds.filter(id => !skipped.has(id)).length

  if (stored)
    invalidateSummaries(ownerId)

  if (syncedIds.length > 0) {
    if (stored)
      await geotrack.markSynced(syncedIds, ownerId)
    else
      await geotrack.markSynced(syncedIds, ownerId, false)

    notifyQueueChange(ownerId, points.filter(p => acceptedSet.has(p.clientPointId)).map(p => p.tsUtc))
  }

  if (trackingOwner() === ownerId) {
    const store = useTrackingStore()
    store.droppedCount += syncedIds.length - stored
    store.duplicateCount += result.duplicateCount ?? 0
  }

  if (syncedIds.length !== points.length)
    throw new PartialSyncError('Сервер подтвердил только часть GPS-точек. Остальные сохранены для повторной отправки.')

  return stored
}

function canSend(ownerId: string, signal: AbortSignal) {
  return !signal.aborted && isAppOnline() && authenticatedOwner() === ownerId
}

async function syncOnce(signal: AbortSignal): Promise<number> {
  const ownerId = authenticatedOwner()

  if (!ownerId)
    return 0

  // JS may still send its older durable queue; Android owns subsequent service points.
  await ensureNativeTrackingSync().catch((error) => {
    console.warn('[Tracking] Native sync setup:', error instanceof Error ? error.message : 'unavailable')
  })

  if (!canSend(ownerId, signal))
    return 0

  let total = await geotrack.syncNative?.() ?? 0

  if (total)
    invalidateSummaries(ownerId)

  for (let i = 0; i < MAX_BATCHES_PER_RUN; i++) {
    const raw = await geotrack.getUnsent(BATCH_SIZE)

    if (!canSend(ownerId, signal) || raw.length === 0)
      break

    total += await sendBatch(raw, ownerId, signal)

    if (raw.length < BATCH_SIZE)
      break
  }

  return total
}

/** Однократная попытка синка */
export function runSync(): Promise<number> {
  if (!isAppOnline())
    return Promise.resolve(0)

  if (activeSync)
    return activeSync

  const store = useTrackingStore()
  const ownerId = trackingOwner()
  const retry = !!store.syncError && authenticatedOwner() === ownerId

  if (retry)
    recordDiagnostic({ name: 'sync.retry', code: 'gps' }, ownerId)

  store.isSyncing = true
  store.syncError = null
  const current = new AbortController()
  upload = current
  activeSync = syncOnce(current.signal).then((count) => {
    if (count > 0 && trackingOwner() === ownerId) {
      store.lastSyncAt = Date.now()
      recordDiagnostic({ name: 'sync.success', code: 'gps', lastSyncAt: store.lastSyncAt }, ownerId)

      if (retry)
        recordDiagnostic({ name: 'sync.recovered', code: 'gps', lastSyncAt: store.lastSyncAt }, ownerId)
    }

    return count
  }).catch((error: unknown) => {
    if (current.signal.aborted)
      return 0

    const raw = error instanceof Error ? error.message : String(error)

    if (trackingOwner() !== ownerId)
      throw error

    const network = /Failed to fetch|NetworkError|Load failed/.test(raw)
    const status = getErrorStatus(error)
    const code = error instanceof PartialSyncError ? 'partial' : network ? 'network' : status === 401 ? 'auth' : 'gps'
    recordDiagnostic(status === 409
      ? { name: 'sync.conflict', code: 'conflict' }
      : { name: 'sync.error', code }, ownerId)

    store.syncError = network
      ? 'Сервер недоступен. GPS-точки сохранены на устройстве и будут отправлены повторно.'
      : `${raw} Не подтверждённые сервером точки остаются на устройстве.`
    throw error
  }).finally(async () => {
    // Clear the shared flight before refresh can schedule another attempt.
    activeSync = null
    upload = null
    store.isSyncing = false
    await store.refreshStatus()
  })

  return activeSync
}

export function startSyncWorker(): void {
  if (timer)
    return

  const { forcedOffline, isOnline } = useConnectivity()
  disconnect = watch(isOnline, (online) => {
    if (!online) {
      upload?.abort()

      return
    }

    // Android resumes forced-offline uploads after its native mode change is confirmed.
    if (!isMobileApp && !forcedOffline.value)
      void resumeSync()
  }, { flush: 'sync' })

  // Немедленный запуск синка при старте
  void runSync().catch((err) => {
    console.warn('[Tracking sync worker]', err?.message || err)
  })
  timer = setInterval(() => {
    void runSync().catch((err) => {
      console.warn('[Tracking sync worker]', err?.message || err)
    })
  }, INTERVAL_IDLE_MS)
}

export async function resumeSync() {
  await activeSync?.catch(() => {})
  await runSync().catch(() => {})
}

export function stopSyncWorker(): void {
  disconnect?.()
  disconnect = null
  upload?.abort()

  if (timer) {
    clearInterval(timer)
    timer = null
  }
}
