import type { TrackingStatus, TrackingTelemetry } from '../services/tracking/geotrack-client'
import { getErrorMessage } from '@injurka/type-utils'
import { defineStore } from 'pinia'
import { observeTrackingStatus } from '../services/telemetry/diagnostics'
import {
  geotrack,
  GeotrackUnavailableError,
  parseTrackPoint,
} from '../services/tracking/geotrack-client'
import { runSync } from '../services/tracking/track-sync'
import { useAuthStore } from './auth.store'

export interface CompletedRecording {
  ownerId: string
  lastFixTsUtc: number | null
  stoppedAt: number
}

export interface ITrackingState {
  completedRecording: CompletedRecording | null
  ownerId: string | null
  lastFixTsUtc: number | null
  lastSavedTsUtc: number | null
  storageError: string | null
  pendingWrites: number
  damagedRecords: number
  recordingMode: 'standard' | 'economy'
  samplingIntervalMs: number
  batteryUsedMah: number | null
  nativeSyncError: string | null
  nativeSyncing: boolean
  legacyQueuePreserved: boolean
  statusCheckedAt: number
  isSupported: boolean
  isRunning: boolean
  isStarting: boolean
  isSyncing: boolean
  unsentCount: number
  droppedCount: number
  duplicateCount: number
  nativeDropped: number
  nativeDuplicates: number
  networkPolicyError: string | null
  network: 'wifi' | 'cellular' | 'offline' | 'other'
  lastError: string | null
  hasPermissionDenied: boolean
  batteryIgnored: boolean | null
  syncError: string | null
  statusRevision: number
  lastSyncAt: number | null
  telemetry: TrackingTelemetry
}

let pollTimer: ReturnType<typeof setInterval> | null = null

const defaultTelemetry: TrackingTelemetry = {
  speedKmh: null,
  accuracyM: null,
  distanceM: 0,
  durationMs: 0,
  activity: 'still',
  lat: null,
  lng: null,
}

/**
 * Хранилище GPS-трекинга: статус записи, живая телеметрия, буфер и синхронизация.
 */
export const useTrackingStore = defineStore('tracking', {
  state: (): ITrackingState => ({
    completedRecording: null,
    ownerId: null,
    lastFixTsUtc: null,
    lastSavedTsUtc: null,
    storageError: null,
    pendingWrites: 0,
    damagedRecords: 0,
    recordingMode: 'standard',
    samplingIntervalMs: 3000,
    batteryUsedMah: null,
    nativeSyncError: null,
    nativeSyncing: false,
    legacyQueuePreserved: false,
    statusCheckedAt: Date.now(),
    isSupported: true,
    isRunning: false,
    isStarting: false,
    isSyncing: false,
    unsentCount: 0,
    droppedCount: 0,
    duplicateCount: 0,
    nativeDropped: 0,
    nativeDuplicates: 0,
    networkPolicyError: null,
    network: 'other',
    lastError: null,
    hasPermissionDenied: false,
    batteryIgnored: null,
    syncError: null,
    statusRevision: 0,
    lastSyncAt: null,
    telemetry: { ...defaultTelemetry },
  }),

  getters: {
    canToggle: state => state.isSupported,
    hasFreshGps: state => state.lastFixTsUtc !== null && state.statusCheckedAt - state.lastFixTsUtc >= -5000 && state.statusCheckedAt - state.lastFixTsUtc <= Math.max(30_000, state.samplingIntervalMs * 2 + 15000),
    recordingLabel(): string {
      if (this.isStarting)
        return 'Запуск записи…'

      if (!this.isRunning)
        return 'Запись остановлена'

      if (!this.lastFixTsUtc)
        return 'Ищем GPS…'

      return this.hasFreshGps ? this.samplingIntervalMs > 3000 ? 'Записывается · экономия в покое' : 'Записывается' : 'Нет свежего GPS'
    },
    storageLabel(): string {
      if (this.damagedRecords > 0)
        return `Повреждены записи GPS: ${this.damagedRecords}`

      if (this.storageError || this.pendingWrites > 0)
        return 'Есть несохранённые точки'

      if (this.unsentCount > 0)
        return `Сохранено на устройстве: ${this.unsentCount}`

      if (this.lastSyncAt)
        return 'Отправлено'

      return 'Нет точек для отправки'
    },
    hasTelemetry: state => state.isRunning || state.telemetry.distanceM > 0 || state.telemetry.speedKmh !== null,
    formattedDuration: (state) => {
      const ms = state.telemetry.durationMs

      if (!ms || ms <= 0)
        return '00:00:00'

      const totalSec = Math.floor(ms / 1000)
      const h = Math.floor(totalSec / 3600)
      const m = Math.floor((totalSec % 3600) / 60)
      const s = totalSec % 60

      return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
    },
    formattedDistance: (state) => {
      const d = state.telemetry.distanceM

      if (d < 1000)
        return `${Math.round(d)} м`

      return `${(d / 1000).toFixed(2)} км`
    },
    accuracyQuality: (state): 'good' | 'medium' | 'poor' | 'unknown' => {
      const acc = state.telemetry.accuracyM

      if (acc === null || !state.lastFixTsUtc || state.statusCheckedAt - state.lastFixTsUtc > Math.max(30_000, state.samplingIntervalMs * 2 + 15000))
        return 'unknown'

      if (acc <= 15)
        return 'good'

      if (acc <= 35)
        return 'medium'

      return 'poor'
    },
  },

  actions: {
    async setRecordingMode(mode: 'standard' | 'economy') {
      await geotrack.setRecordingMode(mode)
      await this.refreshStatus()
    },
    applyNativeStatus(status: TrackingStatus) {
      this.recordingMode = status.recordingMode ?? 'standard'
      this.samplingIntervalMs = status.samplingIntervalMs ?? 3000
      this.batteryUsedMah = status.batteryUsedMah ?? null
      this.nativeSyncError = status.nativeSyncError ?? null
      this.nativeSyncing = status.nativeSyncing ?? false
      this.nativeDropped = status.nativeDropped ?? 0
      this.nativeDuplicates = status.nativeDuplicates ?? 0
    },
    applyStorageStatus(status: TrackingStatus) {
      this.lastSavedTsUtc = status.lastSavedTsUtc ?? null
      this.storageError = status.storageError ?? null
      this.pendingWrites = status.pendingWrites ?? 0
      this.damagedRecords = status.damagedRecords ?? 0
      this.applyNativeStatus(status)
      this.legacyQueuePreserved = status.legacyQueuePreserved ?? false
      this.lastSyncAt = status.lastSyncAt ?? this.lastSyncAt
    },
    updateCompletedRecording(status: TrackingStatus, sameOwner: boolean) {
      if (!sameOwner || status.running) {
        this.completedRecording = null
      }
      else if (this.isRunning && status.ownerId) {
        this.completedRecording = {
          ownerId: status.ownerId,
          lastFixTsUtc: status.lastFixTsUtc ?? this.lastFixTsUtc,
          stoppedAt: Date.now(),
        }
      }
    },
    applyStatus(status: TrackingStatus) {
      const sameOwner = this.ownerId === (status.ownerId ?? null)
      this.updateCompletedRecording(status, sameOwner)

      if (!sameOwner) {
        this.syncError = null
        this.droppedCount = 0
        this.duplicateCount = 0
        this.lastSyncAt = null
        this.telemetry = { ...defaultTelemetry }
      }

      this.ownerId = status.ownerId ?? null
      this.statusCheckedAt = Date.now()
      this.lastFixTsUtc = status.lastFixTsUtc
      this.applyStorageStatus(status)
      this.isRunning = status.running
      this.unsentCount = status.unsentCount
      this.network = status.network
      this.batteryIgnored = status.batteryIgnored
      this.lastError = status.error ?? null
      this.hasPermissionDenied = status.permissionDenied ?? false

      this.telemetry = { ...(status.telemetry ?? defaultTelemetry) }
      observeTrackingStatus(status)
    },

    handleStatusError(e: unknown) {
      if (e instanceof GeotrackUnavailableError) {
        this.isSupported = false
      }
      else {
        const msg = e instanceof Error ? getErrorMessage(e) : String(e)
        this.lastError = msg
      }
    },

    /** Обновление статуса трекера и телеметрии */
    async refreshStatus() {
      if (this.isStarting)
        return

      this.statusCheckedAt = Date.now()
      const revision = ++this.statusRevision

      try {
        const available = await geotrack.isAvailable()
        this.isSupported = available

        if (!available)
          return

        const status: TrackingStatus = await geotrack.status()

        if (this.isStarting || status.transitioning || revision !== this.statusRevision)
          return

        this.applyStatus(status)
      }
      catch (e) {
        if (this.isStarting || revision !== this.statusRevision)
          return

        this.handleStatusError(e)
      }
    },

    async startPolling(intervalMs = 3000) {
      await this.refreshStatus()

      if (pollTimer) {
        clearInterval(pollTimer)
      }

      pollTimer = setInterval(() => {
        void this.refreshStatus()
      }, intervalMs)
    },

    stopPolling() {
      if (pollTimer) {
        clearInterval(pollTimer)
        pollTimer = null
      }
    },

    async requestPermission(): Promise<boolean> {
      try {
        const granted = await geotrack.requestPermission()

        if (granted) {
          this.hasPermissionDenied = false
          this.lastError = null
          await this.toggle(true)

          return true
        }

        await this.refreshStatus()
        this.lastError ??= 'Не удалось получить доступ к геолокации'

        return false
      }
      catch (e) {
        const msg = e instanceof Error ? getErrorMessage(e) : String(e)
        this.lastError = msg

        return false
      }
    },

    async toggle(enable: boolean) {
      if (this.isStarting)
        throw new Error('Дождитесь завершения переключения GPS')

      this.isStarting = true
      this.statusRevision++
      this.lastError = null
      this.hasPermissionDenied = false

      try {
        const status = await (enable ? geotrack.start() : geotrack.stop())
        this.applyStatus(status)

        if (status.running !== enable)
          throw new Error('GPS-сервис не подтвердил переключение записи')

        if (!enable)
          void this.syncNow()
      }
      catch (e) {
        const msg = e instanceof Error ? getErrorMessage(e) : String(e)
        this.lastError = msg

        throw e
      }
      finally {
        this.isStarting = false
        await this.refreshStatus()
      }
    },

    /** Принудительная синхронизация накопившихся точек */
    async syncNow(): Promise<number> {
      const auth = useAuthStore()

      if (!auth.isAuthenticated) {
        this.syncError = 'Для синхронизации точек войдите в аккаунт'

        return 0
      }

      try {
        return await runSync()
      }
      catch {
        return 0
      }
    },

    /** Отметить точки синхронизированными */
    async markSynced(clientPointIds: string[]) {
      await geotrack.markSynced(clientPointIds)
      const status = await geotrack.status()
      this.unsentCount = status.unsentCount
      this.lastSyncAt = Date.now()
    },

    clearError() {
      this.lastError = null
      this.hasPermissionDenied = false
    },

    async requestIgnoreBatteryOptimizations(): Promise<boolean> {
      const res = await geotrack.requestIgnoreBatteryOptimizations()
      await this.refreshStatus()

      return res
    },

    async openAppSettings(): Promise<boolean> {
      return geotrack.openAppSettings()
    },
  },
})

export { parseTrackPoint }
