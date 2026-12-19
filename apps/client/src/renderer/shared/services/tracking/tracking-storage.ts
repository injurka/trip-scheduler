import type { ActivityType, TrackPoint } from './tracking-types'
import { trackingOwner, trackingStorageKey } from './tracking-owner'
import { createTrackingQueue } from './tracking-queue'
import { TRACK_ACTIVITIES } from './tracking-types'

export const STORAGE_POINTS_KEY = 'tripscheduler_tracking_points'
const STORAGE_SESSION_KEY = 'tripscheduler_tracking_session'

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

function parseStoredQueue(raw: string | null): TrackPoint[] {
  if (!raw)
    return []

  const parsed: unknown = JSON.parse(raw)

  if (!Array.isArray(parsed))
    throw new Error('Повреждена локальная очередь GPS. Данные сохранены для восстановления.')

  const points = parsed.map(parseTrackPoint)

  if (points.includes(null))
    throw new Error('В очереди GPS есть некорректные точки. Данные не удалены.')

  return points as TrackPoint[]
}

/** The owner explicitly authorized importing pre-account queues into this account. */
function migrateLegacyQueue(owner: string | null): void {
  const legacy = localStorage.getItem(STORAGE_POINTS_KEY)

  if (!owner || legacy === null)
    return

  const points = parseStoredQueue(legacy)
  const marker = `${STORAGE_POINTS_KEY}:migration-owner`
  const boundOwner = localStorage.getItem(marker)

  if (boundOwner && boundOwner !== owner)
    return

  // Bind before copying so an interrupted migration cannot be claimed by another login.
  localStorage.setItem(marker, owner)
  const key = trackingStorageKey(STORAGE_POINTS_KEY, owner)
  const current = parseStoredQueue(localStorage.getItem(key))
  const merged = new Map(points.map(point => [point.clientPointId, point]))

  for (const point of current) merged.set(point.clientPointId, point)

  localStorage.setItem(key, JSON.stringify([...merged.values()]))
  localStorage.removeItem(STORAGE_POINTS_KEY)
  localStorage.removeItem(STORAGE_SESSION_KEY)
}

function readStoredPoints(owner = trackingOwner()): TrackPoint[] {
  migrateLegacyQueue(owner)

  return parseStoredQueue(localStorage.getItem(trackingStorageKey(STORAGE_POINTS_KEY, owner)))
}

function writeStoredPoints(points: TrackPoint[], owner = trackingOwner()): void {
  // Never evict unacknowledged points, including when storage is full.
  localStorage.setItem(trackingStorageKey(STORAGE_POINTS_KEY, owner), JSON.stringify(points))
}

export const browserQueue = createTrackingQueue<TrackPoint>({
  read: (owner) => {
    try {
      return readStoredPoints(owner)
    }
    catch (error) {
      const ready = parseStoredQueue(localStorage.getItem(trackingStorageKey(STORAGE_POINTS_KEY, owner)))

      if (ready.length)
        return ready

      throw error
    }
  },
  write: (owner, points) => writeStoredPoints(points, owner),
  snapshot: owner => localStorage.getItem(trackingStorageKey(STORAGE_POINTS_KEY, owner)),
  clear: (owner, snapshot) => {
    const key = trackingStorageKey(STORAGE_POINTS_KEY, owner)

    if (localStorage.getItem(key) === snapshot)
      localStorage.removeItem(key)
  },
})
export async function deleteStoredPoint(clientPointId: string): Promise<void> {
  await browserQueue.remove(trackingOwner(), [clientPointId])
}

export interface StoredSession {
  sessionId: string
  startedAt: number
  distanceM: number
  lastPoint: TrackPoint | null
  isRunning: boolean
}

export function readStoredSession(owner = trackingOwner()): StoredSession | null {
  try {
    const raw = localStorage.getItem(trackingStorageKey(STORAGE_SESSION_KEY, owner))

    if (!raw)
      return null

    const parsed = JSON.parse(raw)

    if (parsed && typeof parsed.sessionId === 'string' && typeof parsed.startedAt === 'number') {
      return {
        sessionId: parsed.sessionId,
        startedAt: parsed.startedAt,
        distanceM: typeof parsed.distanceM === 'number' ? parsed.distanceM : 0,
        lastPoint: parsed.lastPoint ? parseTrackPoint(parsed.lastPoint) : null,
        isRunning: Boolean(parsed.isRunning),
      }
    }

    return null
  }
  catch {
    return null
  }
}

export function writeStoredSession(session: StoredSession | null, owner = trackingOwner()): void {
  try {
    if (session) {
      localStorage.setItem(trackingStorageKey(STORAGE_SESSION_KEY, owner), JSON.stringify(session))
    }
    else {
      localStorage.removeItem(trackingStorageKey(STORAGE_SESSION_KEY, owner))
    }
  }
  catch {
    // игнорируем ошибку LocalStorage
  }
}

/** Проверка: была ли активна сессия до закрытия приложения / перезагрузки */
export function hasActiveStoredSession(): boolean {
  const session = readStoredSession()

  return Boolean(session?.isRunning)
}

interface ValidTrackPointRecord extends Record<string, unknown> {
  clientPointId: string
  tsUtc: number
  lat: number
  lng: number
  activity: string
  sessionId: string
}

function isValidPointId(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 8 && value.length <= 64
}

function isValidSessionId(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 4
}

function isValidCoordinate(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function isValidTrackPointRecord(record: Record<string, unknown>): record is ValidTrackPointRecord {
  return isValidPointId(record.clientPointId)
    && typeof record.tsUtc === 'number' && Number.isFinite(record.tsUtc) && record.tsUtc > 0
    && isValidCoordinate(record.lat, -90, 90)
    && isValidCoordinate(record.lng, -180, 180)
    && typeof record.activity === 'string'
    && isValidSessionId(record.sessionId)
}

function normalizeConfidence(value: unknown, fallback: number): number {
  const raw = typeof value === 'number' && Number.isFinite(value) ? value : fallback

  return raw > 0 && raw <= 1
    ? Math.round(raw * 100)
    : Math.round(Math.min(100, Math.max(0, raw)))
}

function getValidOptionalNumber(record: Record<string, unknown>, key: string): number | null {
  const value = record[key]

  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function getNonNegativeOptionalNumber(record: Record<string, unknown>, key: string): number | null {
  const value = getValidOptionalNumber(record, key)

  return value !== null && value >= 0 ? value : null
}

function normalizeBearing(value: number | null): number | null {
  return value === null ? null : (((value % 360) + 360) % 360)
}

function getStoredDeviceActivity(record: Record<string, unknown>): ActivityType | null {
  const value = record.deviceActivity

  return typeof value === 'string' && TRACK_ACTIVITIES.includes(value as ActivityType)
    ? value as ActivityType
    : null
}

function getStoredDeviceActivityConfidence(record: Record<string, unknown>): number | null {
  const value = record.deviceActivityConfidence

  return typeof value === 'number' && Number.isFinite(value) ? normalizeConfidence(value, 0) : null
}

export function parseTrackPoint(raw: unknown): TrackPoint | null {
  if (!isRecord(raw) || !isValidTrackPointRecord(raw))
    return null

  const activity = raw.activity as ActivityType

  if (!TRACK_ACTIVITIES.includes(activity))
    return null

  return {
    clientPointId: raw.clientPointId,
    tsUtc: Math.round(raw.tsUtc as number),
    lat: raw.lat as number,
    lng: raw.lng as number,
    altitude: getValidOptionalNumber(raw, 'altitude'),
    accuracy: getNonNegativeOptionalNumber(raw, 'accuracy'),
    speed: getNonNegativeOptionalNumber(raw, 'speed'),
    bearing: normalizeBearing(getValidOptionalNumber(raw, 'bearing')),
    activity,
    activityConfidence: normalizeConfidence(raw.activityConfidence, 85),
    sessionId: raw.sessionId,
    ...(typeof raw.samplingIntervalMs === 'number' && raw.samplingIntervalMs >= 1000 && raw.samplingIntervalMs <= 60000 ? { samplingIntervalMs: raw.samplingIntervalMs } : {}),
    deviceActivity: getStoredDeviceActivity(raw),
    deviceActivityConfidence: getStoredDeviceActivityConfidence(raw),
  }
}
