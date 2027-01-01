import type { PluginListener } from '@tauri-apps/api/core'
import type { DeviceActivitySample, NormalizedFix, PositionUpdate, ResolvedFixActivity } from './live-fix'
import type { NativeTrackingHealth, NativeTrackingPosition } from './native-location'
import type { StoredSession } from './tracking-storage'
import type { ActivityType, TrackingStatus, TrackingTelemetry, TrackPoint } from './tracking-types'
import { getErrorMessage } from '@injurka/type-utils'
import { ActivityState, bearingDeg, evaluatePointValidity, haversineM, movementEvidence } from '@limiteddissolve/track-processing'
import { addPluginListener, invoke } from '@tauri-apps/api/core'
import { v4 as uuidv4 } from 'uuid'
import { isAppOnline } from '~/shared/lib/connectivity'
import { isMobileApp } from '~/shared/lib/env'
import { BrowserLocation } from './browser-location'
import { DEVICE_ACTIVITY_MIN_CONFIDENCE, DEVICE_ACTIVITY_WINDOW_MS, estimateActivity, getFiniteNumber, hasAcceptableAccuracy, hasValidCoordinates, isMatchingDeviceActivity, normalizeDeviceActivity, normalizePositionUpdate, toPositionUpdate, trustedSpeedMs } from './live-fix'
import { ensureLocationPermission, requestTrackingPermissions } from './native-location'
import { replayNativeSession } from './native-replay'
import { nativeQueueChanges, notifyQueueChange } from './queue-events'
import { SessionDistance } from './session-distance'
import { invalidateSummaries } from './summary-events'
import { trackingOwner, trackingStorageKey } from './tracking-owner'
import { browserQueue, readStoredSession, STORAGE_POINTS_KEY, writeStoredSession } from './tracking-storage'
import { TRACK_ACTIVITIES } from './tracking-types'

export type { StoredSession } from './tracking-storage'
export {
  deleteStoredPoint,
  hasActiveStoredSession,
  parseTrackPoint,
  readStoredSession,
  writeStoredSession,
} from './tracking-storage'
export type { ActivityType, TrackingStatus, TrackingTelemetry, TrackPoint } from './tracking-types'

/** Ошибка плагина: геолокация недоступна на данном устройстве или в браузере. */
export class GeotrackUnavailableError extends Error {
  constructor(message = 'Геолокация недоступна на этом устройстве или в окружении') {
    super(message)
  }
}

function detectNetwork(): 'wifi' | 'cellular' | 'offline' | 'other' {
  if (typeof navigator === 'undefined')
    return 'other'

  if (!isAppOnline())
    return 'offline'

  const conn = (navigator as unknown as { connection?: { type?: string } }).connection

  if (conn?.type) {
    if (conn.type === 'wifi' || conn.type === 'ethernet')
      return 'wifi'

    if (conn.type === 'cellular')
      return 'cellular'
  }

  return 'other'
}

function getTelemetrySpeedKmh(fix: TrackPoint | null): number | null {
  return fix?.activity === 'still' ? 0 : fix?.speed != null ? Math.round(fix.speed * 3.6) : null
}

function getTelemetryPosition(fix: TrackPoint | null): Pick<TrackingTelemetry, 'activity' | 'lat' | 'lng'> {
  return {
    activity: fix?.activity || 'still',
    lat: fix?.lat ?? null,
    lng: fix?.lng ?? null,
  }
}

const LIVE_FIXES_WINDOW_MS = 45_000
const LIVE_FIXES_MAX = 30

// ─── Трекер на базе Web Geolocation API и Tauri Geolocation ──────────────────

class WebGeolocationTracker {
  private ownerId = trackingOwner()
  private ownerChange: Promise<void> | null = null
  private storageError: string | null = null
  private nativeStatusError: string | null = null
  private nativeHealth: NativeTrackingHealth | null = null
  private damagedRecords = 0
  private pendingWrites = 0
  private nativeLegacyQueuePreserved = false
  private lastSavedTsUtc: number | null = null
  private locationError: string | null = null

  public async ensureOwner(): Promise<void> {
    if (this.ownerChange) {
      await this.ownerChange

      return this.ensureOwner()
    }

    if (this.ownerId === trackingOwner())
      return

    // Invalidate callbacks synchronously, before waiting for a start/stop transition.
    ++this.sessionGeneration
    this.ownerChange = (async () => {
      await this.transition?.catch(() => {})

      if (this.isRunning)
        await this.stop()

      this.ownerId = trackingOwner()
      this.currentSessionId = null
      this.lastFixPoint = null
      this.displayFix = null
      this.distance.reset()
      this.sessionStartedAt = 0
      this.lastError = null
      this.permissionDenied = false
      this.locationError = null
      this.storageError = null
      this.writeError = null
      this.transferError = null
      this.pendingWrites = 0
      this.nativeHealth = null
      this.damagedRecords = 0
      this.nativeStatusError = null
      this.lastSavedTsUtc = null
    })().finally(() => { this.ownerChange = null })
    await this.ownerChange
  }

  private browserWrites: Promise<void> = Promise.resolve()
  private pendingBrowser = new Map<string | null, Map<string, TrackPoint>>()
  public async flushBrowserWrites() {
    await this.browserWrites
    const pending = this.pendingBrowser.get(this.ownerId)

    if (pending?.size) {
      this.persistTrackPoint([...pending.values()].at(-1)!)
      await this.browserWrites
    }

    try {
      await browserQueue.count(this.ownerId)
    }
    catch (error) { this.writeError = `Не удалось сохранить GPS-точку: ${getErrorMessage(error)}` }
  }

  private saveSession(session: StoredSession | null) { writeStoredSession(session, this.ownerId) }

  private browser = new BrowserLocation()
  private permissionDenied = false
  private trackingPluginListener: PluginListener | null = null
  private trackingStateListener: PluginListener | null = null
  private batteryOptimizationsIgnored: boolean | null = isMobileApp ? null : true
  private nativeDrain: Promise<void> | null = null
  private transition: Promise<TrackingStatus> | null = null
  private watchdogTimer: ReturnType<typeof setInterval> | null = null
  private currentSessionId: string | null = null
  private sessionStartedAt = 0
  private sessionEndedAt = 0
  private readonly distance = new SessionDistance()
  private displayFix: TrackPoint | null = null
  private displayStopAnchor: { lat: number, lng: number } | null = null
  private lastFixPoint: TrackPoint | null = null
  /**
   * Скользящее окно последних принятых фиксов (сырые координаты + точность).
   * Живое состояние («стою / иду / еду») нельзя определять по паре соседних фиксов:
   * при точности 30–40 м дрожание координат даёт «скорость» 5–20 м/с, и сидящий
   * телефон уезжает на велосипеде. Окно 15+ секунд усредняет дрожание геометрией.
   */
  private liveFixes: Array<{ lat: number, lng: number, tsUtc: number, accuracy: number | null }> = []
  /**
   * Наблюдения Activity Recognition от Android: способ перемещения по акселерометру,
   * независимый от GPS. Используется там, где координаты бессильны — телефон сидящего
   * человека в кармане, велосипед на светофоре, медленная езда при плохом приёме.
   */
  private activityState = new ActivityState()
  private deviceActivitySamples: DeviceActivitySample[] = []
  private lastError: string | null = null
  private writeError: string | null = null
  private transferError: string | null = null
  private isRunning = false
  private consecutiveRejectedCount = 0
  private sessionGeneration = 0

  constructor() {
    this.setupLifecycleListeners()
    const ownerChanged = () => {
      void this.ensureOwner().catch((error) => {
        this.lastError = getErrorMessage(error)
      })
    }
    window.addEventListener('tracking-owner-changed', ownerChanged)
    window.addEventListener('storage', (event) => {
      if (event.key === 'auth_user' || event.key === null)
        ownerChanged()
    })

    const saved = readStoredSession(this.ownerId)

    if (saved) {
      this.currentSessionId = saved.sessionId
      this.sessionStartedAt = saved.startedAt
      this.distance.reset(saved.distanceM, saved.lastPoint)
      this.lastFixPoint = saved.lastPoint
      this.sessionEndedAt = saved.lastPoint?.tsUtc || saved.startedAt

      if (saved.isRunning) {
        this.isRunning = true
        // Автоматически возобновляем отслеживание в фоне
        this.transition = this.resumeTracking().catch((error) => {
          this.lastError = getErrorMessage(error)
        }).then(() => this.getStatus()).finally(() => {
          this.transition = null
        })
      }
    }
  }

  public isSupported(): boolean {
    if (isMobileApp)
      return true

    return typeof navigator !== 'undefined' && 'geolocation' in navigator
  }

  private getTelemetry(now: number): TrackingTelemetry | undefined {
    if (!this.isRunning && !this.lastFixPoint)
      return undefined

    const fix = this.displayFix ?? this.lastFixPoint
    const position = getTelemetryPosition(fix)

    return {
      speedKmh: getTelemetrySpeedKmh(fix),
      accuracyM: this.getTelemetryAccuracy(),
      distanceM: Math.round(this.distance.meters),
      durationMs: this.getTelemetryDuration(now),
      ...position,
    }
  }

  private getTelemetryAccuracy(): number | null {
    const accuracy = this.lastFixPoint?.accuracy

    return accuracy != null ? Math.round(accuracy) : null
  }

  private getTelemetryDuration(now: number): number {
    const endTs = this.isRunning ? now : (this.sessionEndedAt || this.lastFixPoint?.tsUtc || now)

    return this.sessionStartedAt > 0 ? Math.max(0, endTs - this.sessionStartedAt) : 0
  }

  private statusError(): string | null {
    return this.storageFailure() ?? this.nativeStatusError ?? this.lastError ?? this.locationError
  }

  private nativeStatusFields() {
    const health: Partial<NativeTrackingHealth> = this.nativeHealth ?? {}

    return {
      lastSyncAt: Math.max(health.lastSyncAt ?? 0, Number(localStorage.getItem(trackingStorageKey('tripscheduler_tracking_synced', this.ownerId))) || 0) || null,
      nativeSyncError: health.nativeSyncError,
      nativeSyncing: health.nativeSyncing,
      nativeDropped: health.nativeDropped,
      nativeDuplicates: health.nativeDuplicates,
      recordingMode: health.recordingMode ?? 'standard' as const,
      samplingIntervalMs: health.samplingIntervalMs ?? 3000,
      batteryUsedMah: health.batteryUsedMah,
      unsentCount: browserQueue.cachedCount(this.ownerId) + (health.unsentCount ?? 0),
    }
  }

  private storageStatusFields() {
    return {
      storageError: this.storageFailure(),
      pendingWrites: this.pendingWrites + (this.pendingBrowser.get(this.ownerId)?.size ?? 0),
      damagedRecords: this.damagedRecords,
      lastSavedTsUtc: this.lastSavedTsUtc,
    }
  }

  public getStatus(): TrackingStatus {
    return {
      ...this.nativeStatusFields(),
      ...this.storageStatusFields(),
      ownerId: this.ownerId,
      legacyQueuePreserved: this.nativeLegacyQueuePreserved || Boolean(localStorage.getItem(STORAGE_POINTS_KEY)),
      running: this.isRunning,
      transitioning: this.transition !== null,
      network: detectNetwork(),
      lastFixTsUtc: this.lastFixPoint?.tsUtc ?? null,
      batteryIgnored: this.batteryOptimizationsIgnored,
      telemetry: this.getTelemetry(Date.now()),
      permissionDenied: this.permissionDenied,
      error: this.statusError(),
    }
  }

  private runTransition(action: () => Promise<TrackingStatus>): Promise<TrackingStatus> {
    const promise = action().finally(() => {
      if (this.transition === promise)
        this.transition = null
    })
    this.transition = promise

    return promise
  }

  private async nativeState(): Promise<{ health: NativeTrackingHealth, running: boolean } | null> {
    try {
      const health = await this.checkPermissions()

      if (!health)
        throw new Error('Native status unavailable')

      const running = await invoke<boolean>('tracking_is_running')
      this.nativeStatusError = null

      return { health, running }
    }
    catch {
      this.nativeStatusError = 'Не удалось получить статус GPS-сервиса. Повторяем проверку; запись не останавливается.'

      return null
    }
  }

  private async reconcileNativeState(): Promise<void> {
    const state = await this.nativeState()

    if (!state)
      return

    if (state.running && state.health.ownerId !== this.ownerId) {
      // Stop only after a successful status response confirms a different owner.
      await invoke('tracking_stop')
      await this.waitForNativeState(false)
      state.running = false
    }

    if (state.running) {
      if (!this.isRunning || state.health.sessionId !== this.currentSessionId || !this.trackingPluginListener)
        await this.runTransition(() => this.attachNativeSession(state.health))
    }
    else if (this.isRunning) {
      await this.runTransition(() => this.stop())
      void import('./track-sync').then(m => m.runSync()).catch(() => {})
    }

    await this.drainNativeBufferedPoints()
    await this.checkPermissions()
  }

  private async attachNativeSession(health: NativeTrackingHealth): Promise<TrackingStatus> {
    if (!health.sessionId || health.ownerId !== this.ownerId)
      throw new Error('Не удалось подтвердить владельца и сессию GPS-записи')

    const sameSession = this.currentSessionId === health.sessionId

    if (!sameSession) {
      this.distance.reset()
      this.lastFixPoint = null
      this.displayFix = null
      this.displayStopAnchor = null
      this.liveFixes = []
      this.activityState.reset()
      this.deviceActivitySamples = []
    }

    this.currentSessionId = health.sessionId
    this.sessionStartedAt = health.sessionStartedAt ?? (sameSession ? this.sessionStartedAt : Date.now())
    this.sessionEndedAt = 0
    this.isRunning = true
    const generation = ++this.sessionGeneration

    await this.startWatchers(generation, true)
    this.startWatchdog()
    await this.drainNativeBufferedPoints()
    this.saveSession({
      sessionId: health.sessionId,
      startedAt: this.sessionStartedAt,
      distanceM: this.distance.meters,
      lastPoint: this.lastFixPoint,
      isRunning: true,
    })

    return this.getStatus()
  }

  public async refreshNativeStatus(): Promise<void> {
    if (!isMobileApp || this.transition)
      return

    await this.reconcileNativeState()
  }

  private storageFailure() {
    return this.storageError ?? browserQueue.error(this.ownerId) ?? this.writeError ?? this.transferError
  }

  public getTransferError() {
    return this.transferError
  }

  public start(): Promise<TrackingStatus> {
    if (this.transition)
      return this.transition

    return this.runTransition(() => this.startInternal())
  }

  private async attachIfNativeRunning(): Promise<TrackingStatus | null> {
    if (!isMobileApp)
      return null

    const state = await this.nativeState()

    if (!state)
      throw new Error(this.nativeStatusError!)

    if (state.running && state.health.ownerId === this.ownerId)
      return this.attachNativeSession(state.health)

    if (state.running) {
      await invoke('tracking_stop')
      await this.waitForNativeState(false)
    }

    return null
  }

  private async startInternal(): Promise<TrackingStatus> {
    if (!this.isSupported()) {
      throw new GeotrackUnavailableError('Геолокация не поддерживается данным браузером или устройством')
    }

    if (this.isRunning) {
      return this.getStatus()
    }

    const attached = await this.attachIfNativeRunning()

    if (attached)
      return attached

    if (!this.ownerId)
      throw new Error('Для записи GPS войдите в аккаунт')

    this.lastSavedTsUtc = null
    this.transferError = null
    this.lastError = null
    this.permissionDenied = false
    this.locationError = null
    const generation = ++this.sessionGeneration

    // Начинаем новую сессию
    this.currentSessionId = uuidv4()
    this.sessionStartedAt = Date.now()
    this.sessionEndedAt = 0
    this.distance.reset()
    this.displayFix = null
    this.displayStopAnchor = null
    this.lastFixPoint = null
    this.liveFixes = []
    this.activityState.reset()
    this.deviceActivitySamples = []
    this.isRunning = true

    this.saveSession({
      sessionId: this.currentSessionId,
      startedAt: this.sessionStartedAt,
      distanceM: 0,
      lastPoint: null,
      isRunning: true,
    })

    try {
      await this.startWatchers(generation)
      await this.checkPermissions()

      if (!this.isRunning)
        throw new Error(this.locationError ?? 'Запись остановлена')

      this.startWatchdog()
      this.requestImmediateFix()

      return this.getStatus()
    }
    catch (e) {
      await this.stop()
      const msg = e instanceof Error ? e.message : String(e)
      this.lastError = msg
      throw e
    }
  }

  /** Автоматическое возобновление ранее активной сессии после перезапуска/сворачивания */
  private async resumeTracking(): Promise<void> {
    if (!this.isRunning)
      return

    if (isMobileApp) {
      await this.reconcileNativeState()

      return
    }

    const generation = ++this.sessionGeneration

    try {
      await this.startWatchers(generation)

      if (!this.isRunning)
        throw new Error(this.locationError ?? 'Запись остановлена')

      this.startWatchdog()
      this.requestImmediateFix()
      void import('./track-sync').then(m => m.runSync()).catch(() => {})
    }
    catch (error) {
      this.lastError = getErrorMessage(error)
      await this.stop()
    }
  }

  private setupLifecycleListeners(): void {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void this.onAppResume()
        }
      })
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('focus', () => {
        void this.onAppResume()
      })
      window.addEventListener('online', () => {
        void import('./track-sync').then(m => m.runSync()).catch(() => {})
      })
    }
  }

  private async onAppResume(): Promise<void> {
    if (isMobileApp) {
      await this.refreshNativeStatus()
    }

    if (!this.isRunning)
      return

    void this.drainNativeBufferedPoints()
    this.requestImmediateFix()
    void import('./track-sync').then(m => m.runSync()).catch(() => {})
  }

  private async drainNativeBufferedPoints(through = this.nativeHealth?.lastSavedTsUtc): Promise<void> {
    if (!isMobileApp)
      return

    const generation = this.sessionGeneration

    // A second waiter may have a newer upper bound. Re-check after every in-flight page.
    while (this.nativeDrain)
      await this.nativeDrain

    if (generation !== this.sessionGeneration)
      return

    const work = this.nativeHealth?.nativeSyncConfigured
      ? this.recoverActiveSession(through)
      : this.transferNativeBufferedPoints()
    this.nativeDrain = work.finally(() => {
      this.nativeDrain = null
    })

    return this.nativeDrain
  }

  private async recoverActiveSession(through?: number | null) {
    const ownerId = this.ownerId
    const sessionId = this.currentSessionId
    const generation = this.sessionGeneration
    const isCurrent = () => this.isRunning && generation === this.sessionGeneration && this.ownerId === trackingOwner()
      && ownerId === this.ownerId && sessionId === this.currentSessionId

    if (!through || !ownerId || !sessionId || this.nativeHealth?.sessionId !== sessionId)
      return

    try {
      await replayNativeSession({
        ownerId,
        sessionId,
        after: this.lastFixPoint?.tsUtc ?? 0,
        through,
        isCurrent,
        append: batch => this.replayBufferedTelemetry(batch),
      })

      if (isCurrent())
        this.transferError = null
    }
    catch (error) {
      this.reportReplayError(error, isCurrent)
    }
  }

  private reportReplayError(error: unknown, isCurrent: () => boolean) {
    if (isCurrent())
      this.transferError = `Не удалось восстановить показания GPS: ${getErrorMessage(error)}`
  }

  private createBufferedPoint(pos: NativeTrackingPosition, previousPoint: TrackPoint | null = null): TrackPoint | null {
    if (!pos.timestamp)
      return null

    const update = toPositionUpdate(pos)
    const chronologicalPrev = previousPoint?.sessionId === pos.sessionId && previousPoint.tsUtc < pos.timestamp ? previousPoint : null
    const fix = update && normalizePositionUpdate(update, chronologicalPrev)

    if (!fix || !update || this.shouldRejectPosition(fix, chronologicalPrev))
      return null

    const activity = this.resolvePositionActivity(fix, update)
    const point = this.createTrackPoint(fix, activity)

    point.samplingIntervalMs = pos.samplingIntervalMs
    point.sessionId = pos.sessionId
    point.clientPointId = pos.clientPointId

    return point
  }

  private replayBufferedTelemetry(buffered: NativeTrackingPosition[]): void {
    const points: TrackPoint[] = []
    const sorted = buffered.filter(p => p.ownerId === this.ownerId && p.sessionId === this.currentSessionId)
      .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0))

    for (const position of sorted) {
      const previous = points.at(-1) ?? this.lastFixPoint

      if (!position.timestamp || (previous && position.timestamp <= previous.tsUtc))
        continue

      const point = this.createBufferedPoint(position, previous)

      if (point)
        points.push(point)
    }

    const last = points.at(-1)

    if (!last)
      return

    this.lastFixPoint = last
    this.updateDisplayFix(this.distance.append(points), last)
    this.locationError = null

    if (this.isRunning) {
      try {
        this.persistSessionPoint(last)
      }
      catch (error) {
        this.writeError = `Не удалось сохранить GPS-точку: ${getErrorMessage(error)}`
      }
    }
  }

  // eslint-disable-next-line complexity
  private async transferNativeBufferedPoints(): Promise<void> {
    if (!this.ownerId || this.nativeHealth?.nativeSyncConfigured)
      return

    const NATIVE_BUFFER_BATCH_LIMIT = 500
    const MAX_DRAIN_ITERATIONS = 50

    try {
      for (let iteration = 0; iteration < MAX_DRAIN_ITERATIONS; iteration++) {
        const buffered: NativeTrackingPosition[] = await invoke<NativeTrackingPosition[]>('tracking_get_buffered', { ownerId: this.ownerId })

        if (!Array.isArray(buffered) || buffered.length === 0)
          break

        const sorted: NativeTrackingPosition[] = [...buffered].sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0))
        const queue: TrackPoint[] = []
        const ids = new Set(queue.map(point => point.clientPointId))
        const clientPointIds: string[] = []
        const newPositionsForReplay: NativeTrackingPosition[] = []
        let previousPoint: TrackPoint | null = (this.lastFixPoint && sorted[0]?.timestamp && this.lastFixPoint.tsUtc < sorted[0].timestamp)
          ? this.lastFixPoint
          : null

        for (const pos of sorted) {
          if (pos.ownerId !== this.ownerId)
            throw new Error('Владелец нативной GPS-точки не совпадает с аккаунтом')

          if (!pos.clientPointId || !pos.sessionId)
            throw new Error('У GPS-точки нет идентификатора записи')

          clientPointIds.push(pos.clientPointId)

          const point = this.createBufferedPoint(pos, previousPoint)

          if (!point || !pos.timestamp)
            continue

          previousPoint = point

          if (!ids.has(point.clientPointId)) {
            queue.push(point)
            ids.add(point.clientPointId)
            newPositionsForReplay.push(pos)
          }
        }

        await browserQueue.put(this.ownerId, queue)
        // Acknowledge native storage only after the durable browser write succeeded.
        await invoke('tracking_ack_buffered', { clientPointIds, ownerId: this.ownerId })

        if (newPositionsForReplay.length > 0) {
          this.replayBufferedTelemetry(newPositionsForReplay)
        }

        if (buffered.length < NATIVE_BUFFER_BATCH_LIMIT)
          break
      }

      this.transferError = null
    }
    catch (e) {
      this.transferError = `Не удалось сохранить GPS-точки: ${getErrorMessage(e)}`
      console.warn('[Tracking] Ошибка выгрузки буфера точек:', e)
    }
  }

  private async startWatchers(generation: number, attachOnly = false): Promise<void> {
    await this.stopWatchers(false)

    if (!isMobileApp) {
      this.browser.start(position => this.handlePositionUpdate(position), error => this.handlePositionError(error))

      return
    }

    // Нативный Android Foreground Service. Он является основным непрерывным
    // источником координат на мобильном устройстве и работает при погашенном экране.
    await this.startNativeWatchers(generation, attachOnly)
  }

  private shouldReplayThrough(timestamp: number) {
    if (!this.nativeHealth?.nativeSyncConfigured)
      return false

    // A callback can beat the resume status check. Fill missing samples before advancing the cursor.
    const elapsed = timestamp - (this.lastFixPoint?.tsUtc ?? this.sessionStartedAt)

    return Boolean(this.nativeDrain || this.transferError) || elapsed > (this.lastFixPoint?.samplingIntervalMs ?? 3000) * 1.5
  }

  private async listenNativeLocations(isCurrent: () => boolean): Promise<boolean> {
    const listener = await addPluginListener<NativeTrackingPosition>('tracking', 'locationUpdate', async (position) => {
      if (!isCurrent() || position.ownerId !== this.ownerId || position.sessionId !== this.currentSessionId)
        return

      if (position.timestamp && this.shouldReplayThrough(position.timestamp)) {
        await this.drainNativeBufferedPoints(position.timestamp)

        // A failed read must not advance the cursor past recoverable background fixes.
        if (this.transferError)
          return
      }

      if (!isCurrent())
        return

      const update = toPositionUpdate(position)

      if (update)
        this.handlePositionUpdate(update)
    })

    if (!isCurrent()) {
      void listener.unregister().catch(() => {})
      void invoke('tracking_stop').catch(() => {})

      return false
    }

    this.trackingPluginListener = listener
    void this.drainNativeBufferedPoints()

    return true
  }

  private async startNativeForegroundService(isCurrent: () => boolean, attachOnly = false): Promise<void> {
    if (!attachOnly)
      await invoke('tracking_start', { ownerId: this.ownerId, sessionId: this.currentSessionId })

    await this.waitForNativeState(true)

    if (!isCurrent()) {
      void invoke('tracking_stop').catch(() => {})

      return
    }

    const stateListener = await addPluginListener<{ running: boolean }>('tracking', 'trackingStateChanged', (state) => {
      if (state && !state.running && isCurrent()) {
        void this.runTransition(() => this.stop())
          .then(() => {
            void import('./track-sync').then(m => m.runSync()).catch(() => {})
          })
          .catch((error) => {
            this.lastError = getErrorMessage(error)
          })
      }
    })

    if (!isCurrent()) {
      void stateListener.unregister().catch(() => {})
      void invoke('tracking_stop').catch(() => {})

      return
    }

    this.trackingStateListener = stateListener
    await this.listenNativeLocations(isCurrent)
  }

  private async startNativeWatchers(generation: number, attachOnly = false): Promise<void> {
    const isCurrent = () => this.isRunning && this.sessionGeneration === generation

    if (attachOnly) {
      await this.startNativeForegroundService(isCurrent, true)

      return
    }

    const granted = await ensureLocationPermission(isCurrent)

    if (!isCurrent())
      return

    this.permissionDenied = !granted

    if (!granted)
      throw new Error('Разрешите геолокацию в настройках приложения Android.')

    const ignored = await requestTrackingPermissions(isCurrent)

    if (!isCurrent())
      return

    this.batteryOptimizationsIgnored = ignored ?? this.batteryOptimizationsIgnored

    await this.startNativeForegroundService(isCurrent)
  }

  private async waitForNativeState(running: boolean): Promise<void> {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await invoke<boolean>('tracking_is_running') === running)
        return

      await new Promise(resolve => setTimeout(resolve, 100))
    }

    throw new Error('Android не подтвердил изменение состояния GPS-сервиса')
  }

  private async stopWatchers(stopNative = true): Promise<void> {
    this.browser.stop()

    if (isMobileApp) {
      if (stopNative) {
        await invoke('tracking_stop')
        await this.waitForNativeState(false)
      }

      if (this.trackingPluginListener) {
        void this.trackingPluginListener.unregister().catch(() => {})
        this.trackingPluginListener = null
      }

      if (this.trackingStateListener) {
        void this.trackingStateListener.unregister().catch(() => {})
        this.trackingStateListener = null
      }
    }
  }

  private startWatchdog(): void {
    this.stopWatchdog()
    this.watchdogTimer = setInterval(() => {
      if (!this.isRunning) {
        this.stopWatchdog()

        return
      }

      void this.drainNativeBufferedPoints()

      const now = Date.now()
      const timeSinceLastFix = this.lastFixPoint ? (now - this.lastFixPoint.tsUtc) : (now - this.sessionStartedAt)

      // Если координаты не поступали более 20 секунд, запрашиваем свежую координату в браузере
      if (timeSinceLastFix > 20000) {
        this.requestImmediateFix()
      }
    }, 15000)
  }

  private stopWatchdog(): void {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer)
      this.watchdogTimer = null
    }
  }

  private requestImmediateFix(): void {
    // On Android only service callbacks correspond to journaled fixes. An ad-hoc
    // WebView/plugin fix has no durable copy and must not appear as recorded GPS.
    if (isMobileApp)
      return

    this.browser.requestFix()
  }

  public async stop(): Promise<TrackingStatus> {
    if (isMobileApp && this.isRunning && this.ownerId === trackingOwner()) {
      const health = await this.checkPermissions()

      if (health?.nativeSyncConfigured)
        await this.drainNativeBufferedPoints(health.lastSavedTsUtc)
    }

    const previousGeneration = this.sessionGeneration++

    try {
      await this.stopWatchers()
    }
    catch (error) {
      this.sessionGeneration = previousGeneration
      this.lastError = getErrorMessage(error)
      throw error
    }

    await this.drainNativeBufferedPoints()
    await this.flushBrowserWrites()
    this.isRunning = false
    this.stopWatchdog()

    if (this.sessionStartedAt > 0) {
      this.sessionEndedAt = Date.now()
    }

    this.saveSession(null)

    return this.getStatus()
  }

  private async requestMobilePermission(): Promise<boolean> {
    try {
      const granted = await ensureLocationPermission(() => true, true)
      this.permissionDenied = !granted

      if (granted)
        return true

      this.lastError = 'Доступ к геолокации запрещён. Для непрерывной записи при выключенном экране выберите «Разрешить в любом режиме» (Allow all the time) в настройках приложения Android.'

      return false
    }
    catch (error) {
      const message = getErrorMessage(error) || String(error)
      this.lastError = `Ошибка запроса прав геолокации: ${message}`
      console.warn('[Tracking] Ошибка запроса прав в Tauri:', error)

      return false
    }
  }

  private requestBrowserPermission(): Promise<boolean> {
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(() => resolve(true), (error) => {
        this.handlePositionError(error)
        resolve(false)
      }, { timeout: 10000, enableHighAccuracy: true })
    })
  }

  public async requestPermission(): Promise<boolean> {
    if (isMobileApp)
      return this.requestMobilePermission()

    if (typeof navigator !== 'undefined' && 'geolocation' in navigator)
      return this.requestBrowserPermission()

    return false
  }

  private applyNativeStorage(perm: NativeTrackingHealth) {
    this.storageError = perm.storageError ?? null
    this.pendingWrites = perm.pendingWrites ?? 0
    this.damagedRecords = perm.damagedRecords ?? 0
    this.lastSavedTsUtc = perm.lastSavedTsUtc ?? null
  }

  private applyNativeQueueStatus(perm: NativeTrackingHealth) {
    if (nativeQueueChanges(this.ownerId, this.nativeHealth, perm))
      invalidateSummaries(this.ownerId)

    this.nativeHealth = perm
    this.applyNativeStorage(perm)
  }

  public async checkPermissions(): Promise<NativeTrackingHealth | null> {
    if (!isMobileApp)
      return null

    try {
      const perm = await invoke<NativeTrackingHealth>('tracking_check_permissions')

      if (perm) {
        this.batteryOptimizationsIgnored = perm.batteryOptimizationsIgnored
        this.nativeLegacyQueuePreserved = perm.legacyQueuePreserved ?? false

        if (perm.ownerId === this.ownerId) {
          this.applyNativeQueueStatus(perm)
        }
      }

      return perm
    }
    catch {
      return null
    }
  }

  /**
   * Разрешение на распознавание активности (Android 10+). Оно не критично: без него
   * трекер продолжает работать по координатам, поэтому отказ не считается ошибкой.
   */
  public async requestActivityPermission(): Promise<boolean> {
    if (!isMobileApp)
      return true

    try {
      const res = await invoke<boolean>('tracking_request_activity_permission')
      await this.checkPermissions()

      return res
    }
    catch {
      return false
    }
  }

  public async requestIgnoreBatteryOptimizations(): Promise<boolean> {
    if (!isMobileApp)
      return true

    try {
      const res = await invoke<boolean>('tracking_request_ignore_battery_optimizations')
      await this.checkPermissions()

      return res
    }
    catch {
      return false
    }
  }

  public async openAppSettings(): Promise<boolean> {
    if (!isMobileApp)
      return false

    try {
      return await invoke<boolean>('tracking_open_app_settings')
    }
    catch {
      return false
    }
  }

  /**
   * Регистрирует наблюдение Activity Recognition от Android. Окно ограничено по времени и
   * по количеству: старое наблюдение не должно влиять на текущее состояние.
   */
  private pushDeviceActivity(sample: DeviceActivitySample): void {
    if (!sample.tsUtc)
      sample.tsUtc = Date.now()

    this.deviceActivitySamples.push(sample)
    const from = sample.tsUtc - DEVICE_ACTIVITY_WINDOW_MS
    this.deviceActivitySamples = this.deviceActivitySamples.filter(s => s.tsUtc >= from).slice(-10)
  }

  /**
   * Последнее состояние Transition API. Повторение в GPS-фиксах не повышает его вес.
   */
  private deviceRecoHint(): { activity: ActivityType, confidence: number } | null {
    // Transition events represent a persistent state; repeated GPS fixes are not independent votes.
    const latest = this.deviceActivitySamples[this.deviceActivitySamples.length - 1]

    return latest && latest.confidence >= DEVICE_ACTIVITY_MIN_CONFIDENCE
      ? { activity: latest.activity, confidence: latest.confidence }
      : null
  }

  /**
   * Итоговая активность момента. Геометрия окна — арбитр (она проверяема), сигнал устройства —
   * решающий голос там, где GPS слеп: движение без смещения координат (телефон в кармане,
   * велосипед на светофоре, медленная езда при плохом приёме). Ровно поэтому «сижу, а трекер
   * говорит велосипед» больше не возникает: без подтверждённого смещения поверить можно только
   * самому устройству, а оно в покое уверенно сообщает STILL.
   */
  private resolveLiveActivity(evidence: ReturnType<typeof movementEvidence>, speedMs: number): { activity: ActivityType, confidence: number } {
    const device = this.deviceRecoHint()

    if (evidence.credible && speedMs * 3.6 > 35)
      return { activity: 'vehicle', confidence: 90 }

    if (device && device.activity !== 'still')
      return device

    if (evidence.credible)
      return { activity: estimateActivity(speedMs), confidence: 88 }

    if (device)
      return device

    if (evidence.windowMs < 15_000)
      return { activity: 'unknown', confidence: 0 }

    return { activity: 'still', confidence: 95 }
  }

  private shouldRejectPosition(fix: NormalizedFix, previous: TrackPoint | null = this.lastFixPoint): boolean {
    if (!previous)
      return false

    const distance = haversineM(
      previous.lat,
      previous.lng,
      fix.lat,
      fix.lng,
    )

    if (distance < 1 && fix.ts - previous.tsUtc < 800)
      return true

    const validity = evaluatePointValidity({ ...fix, tsUtc: fix.ts }, previous)

    if (!validity.isValid) {
      this.consecutiveRejectedCount++
      console.warn(`[Tracking] Точка пропущена из-за аномалии (${this.consecutiveRejectedCount}/3): ${validity.reason}`)
      this.resetAnchorAfterRepeatedRejections()

      return true
    }

    this.consecutiveRejectedCount = 0

    if (fix.bearing === null && distance > 3) {
      fix.bearing = bearingDeg(
        previous.lat,
        previous.lng,
        fix.lat,
        fix.lng,
      )
    }

    return false
  }

  private resetAnchorAfterRepeatedRejections() {
    if (this.consecutiveRejectedCount < 3)
      return

    console.warn('[Tracking] Серия отклонений: сброс якорной точки и перекалибровка на новые координаты.')
    this.lastFixPoint = null
    this.liveFixes = []
    this.activityState.reset()
    this.consecutiveRejectedCount = 0
  }

  private resolvePositionActivity(fix: NormalizedFix, position: PositionUpdate): ResolvedFixActivity {
    // A rolling window distinguishes real movement from GPS drift while stationary.
    this.liveFixes.push({ lat: fix.lat, lng: fix.lng, tsUtc: fix.ts, accuracy: fix.accuracy })
    const liveWindowFrom = fix.ts - LIVE_FIXES_WINDOW_MS
    this.liveFixes = this.liveFixes.filter(item => item.tsUtc >= liveWindowFrom).slice(-LIVE_FIXES_MAX)
    const evidence = movementEvidence(this.liveFixes)
    const speedMs = trustedSpeedMs(evidence, fix.speed)
    const deviceSample = normalizeDeviceActivity(position.activity, position.activityConfidence)

    this.updateDeviceActivitySamples(deviceSample, fix.ts)

    const candidate = this.resolveLiveActivity(evidence, speedMs)
    const resolved = {
      activity: this.activityState.update(
        candidate.activity,
        fix.ts,
        evidence.credible && speedMs * 3.6 > 35,
        isMatchingDeviceActivity(deviceSample, candidate.activity),
      ),
      confidence: candidate.confidence,
    }

    return {
      ...resolved,
      speedMs,
      deviceActivity: deviceSample?.activity ?? null,
      deviceActivityConfidence: deviceSample?.confidence ?? null,
    }
  }

  private updateDeviceActivitySamples(sample: DeviceActivitySample | null, ts: number) {
    if (!sample) {
      this.deviceActivitySamples = []

      return
    }

    sample.tsUtc = ts
    this.pushDeviceActivity(sample)
  }

  private createTrackPoint(fix: NormalizedFix, activity: ResolvedFixActivity): TrackPoint {
    return {
      clientPointId: uuidv4(),
      tsUtc: fix.ts,
      lat: fix.lat,
      lng: fix.lng,
      altitude: fix.altitude,
      accuracy: fix.accuracy,
      speed: fix.speed,
      bearing: fix.bearing,
      activity: activity.activity,
      activityConfidence: activity.confidence,
      sessionId: this.currentSessionId || uuidv4(),
      deviceActivity: activity.deviceActivity,
      deviceActivityConfidence: activity.deviceActivityConfidence,
    }
  }

  private updateDisplayFix(prepared: ReturnType<SessionDistance['append']>, point: TrackPoint) {
    const display = prepared[prepared.length - 1]

    if (display?.stop) {
      this.displayStopAnchor ??= { lat: display.lat, lng: display.lng }
      this.displayFix = { ...display, ...this.displayStopAnchor }
    }
    else {
      this.displayStopAnchor = null
      this.displayFix = display ?? point
    }
  }

  private persistTrackPoint(point: TrackPoint) {
    const owner = this.ownerId
    const pending = this.pendingBrowser.get(owner) ?? new Map<string, TrackPoint>()
    pending.set(point.clientPointId, point)
    this.pendingBrowser.set(owner, pending)
    this.browserWrites = this.browserWrites.then(async () => {
      const points = [...pending.values()]

      if (!points.length)
        return

      try {
        await browserQueue.put(owner, points)
        points.forEach(p => pending.delete(p.clientPointId))
        notifyQueueChange(owner, points.map(p => p.tsUtc))

        if (owner !== this.ownerId)
          return

        const last = points.at(-1)!
        this.lastSavedTsUtc = last.tsUtc

        if (last.sessionId === this.currentSessionId && this.isRunning)
          this.persistSessionPoint(last)

        this.writeError = null
      }
      catch (error) { this.writeError = `Не удалось сохранить GPS-точку: ${getErrorMessage(error)}` }
    })
  }

  private persistSessionPoint(point: TrackPoint): void {
    this.saveSession({
      sessionId: this.currentSessionId || point.sessionId,
      startedAt: this.sessionStartedAt,
      distanceM: this.distance.meters,
      lastPoint: point,
      isRunning: this.isRunning,
    })
  }

  private handlePositionUpdate(position: PositionUpdate): void {
    const fix = normalizePositionUpdate(position, this.lastFixPoint)

    if (!this.isRunning || this.ownerId !== trackingOwner() || !fix || this.shouldRejectPosition(fix))
      return

    this.permissionDenied = false
    this.locationError = null
    const activity = this.resolvePositionActivity(fix, position)
    const point = this.createTrackPoint(fix, activity)
    point.samplingIntervalMs = position.samplingIntervalMs

    this.lastFixPoint = point
    const prepared = this.distance.append([point])
    this.updateDisplayFix(prepared, point)

    try {
      // Android keeps its own durable copy until transfer succeeds.
      if (isMobileApp) {
        this.persistSessionPoint(point)
      }
      else {
        this.persistTrackPoint(point)
      }
    }
    catch (error) {
      this.writeError = `Не удалось сохранить GPS-точку: ${getErrorMessage(error)}`
    }
  }

  private handlePositionError(err: GeolocationPositionError): void {
    switch (err.code) {
      case err.PERMISSION_DENIED:
        this.permissionDenied = true
        this.locationError = 'Разрешите геолокацию в настройках сайта и повторите запуск.'

        if (this.isRunning) {
          this.isRunning = false
          this.sessionGeneration++
          this.browser.stop()
          this.stopWatchdog()
          this.saveSession(null)
          window.dispatchEvent(new Event('tracking-status-changed'))
        }

        break
      case err.POSITION_UNAVAILABLE:
        this.locationError = 'Сигнал GPS недоступен (попробуйте на открытом пространстве)'
        break
      case err.TIMEOUT:
        this.locationError = 'Таймаут ожидания координат GPS'
        break
      default:
        this.locationError = err.message || 'Ошибка геолокации'
    }
  }
}

function localPendingPoint(position: NativeTrackingPosition): TrackPoint {
  return {
    clientPointId: position.clientPointId,
    sessionId: position.sessionId,
    tsUtc: position.timestamp!,
    lat: position.latitude,
    lng: position.longitude,
    speed: position.speed ?? null,
    accuracy: position.accuracy ?? null,
    altitude: position.altitude ?? null,
    bearing: position.heading ?? null,
    activity: 'unknown',
    activityConfidence: 0,
    deviceActivity: TRACK_ACTIVITIES.includes(position.activity as ActivityType) ? position.activity as ActivityType : null,
    deviceActivityConfidence: position.activityConfidence,
    samplingIntervalMs: position.samplingIntervalMs,
    localPending: true,
  }
}

const trackerInstance = new WebGeolocationTracker()

/**
 * Клиент трекинга: работает в браузере, PWA и в нативной сборке Tauri.
 */
export const geotrack = {
  async isAvailable(): Promise<boolean> {
    return trackerInstance.isSupported()
  },

  async requestPermission(): Promise<boolean> {
    return trackerInstance.requestPermission()
  },

  async start(): Promise<TrackingStatus> {
    await trackerInstance.ensureOwner()

    return trackerInstance.start()
  },

  async stop(): Promise<TrackingStatus> {
    return trackerInstance.stop()
  },

  async status(): Promise<TrackingStatus> {
    await trackerInstance.ensureOwner()
    await trackerInstance.refreshNativeStatus()
    await trackerInstance.flushBrowserWrites()

    return trackerInstance.getStatus()
  },

  async getUnsent(limit = 500): Promise<TrackPoint[]> {
    await trackerInstance.ensureOwner()
    await trackerInstance.flushBrowserWrites()
    let refreshError: unknown

    try {
      await trackerInstance.refreshNativeStatus()
    }
    catch (error) {
      refreshError = error
    }

    // Read the durable account queue without requiring another native/legacy copy.
    // Its acknowledgement frees space even when importing the next batch hit quota.
    const ready = await browserQueue.read(trackingOwner(), limit)

    if (ready.length)
      return ready.slice(0, limit)

    if (refreshError)
      throw refreshError

    const error = trackerInstance.getTransferError()

    if (error)
      throw new Error(error)

    return browserQueue.read(trackingOwner(), limit)
  },

  async syncNative(): Promise<number> {
    return isMobileApp ? invoke<number>('tracking_sync_now') : 0
  },
  async localPoints(from: number, until: number): Promise<TrackPoint[]> {
    const owner = trackingOwner()

    if (!owner)
      return []

    const browser = await browserQueue.read(
      owner,
      100_000,
      from,
      until,
    )
    const native = isMobileApp ? await invoke<NativeTrackingPosition[]>('tracking_get_local_points', { ownerId: owner, from, until }) : []

    if (trackingOwner() !== owner)
      return []

    const result = new Map<string, TrackPoint>(browser.map(point => [point.clientPointId, { ...point, localPending: true }]))

    for (const position of Array.isArray(native) ? native : []) {
      if (position.ownerId !== owner || !position.timestamp)
        continue

      const accuracy = getFiniteNumber(position.accuracy)

      if (!hasValidCoordinates(position.latitude, position.longitude) || !hasAcceptableAccuracy(accuracy))
        continue

      result.set(position.clientPointId, localPendingPoint(position))
    }

    return [...result.values()].sort((a, b) => a.tsUtc - b.tsUtc)
  },
  async setRecordingMode(mode: 'standard' | 'economy') {
    if (isMobileApp)
      await invoke('tracking_set_mode', { mode })
  },

  async markSynced(clientPointIds: string[], ownerId = trackingOwner(), stored = true): Promise<void> {
    await browserQueue.remove(ownerId, clientPointIds)

    if (stored && clientPointIds.length)
      localStorage.setItem(trackingStorageKey('tripscheduler_tracking_synced', ownerId), String(Date.now()))
  },

  async checkPermissions() {
    return trackerInstance.checkPermissions()
  },

  async requestIgnoreBatteryOptimizations(): Promise<boolean> {
    return trackerInstance.requestIgnoreBatteryOptimizations()
  },

  async openAppSettings(): Promise<boolean> {
    return trackerInstance.openAppSettings()
  },

  async setConfig(_cfg: {
    maxUpdateDelayMs?: number
    stillIntervalMs?: number
    activeIntervalMs?: number
    activeMinDistanceM?: number
  }): Promise<void> {
    // В будущих расширениях
  },
}
