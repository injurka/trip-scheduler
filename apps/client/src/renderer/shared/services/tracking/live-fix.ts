import type { movementEvidence } from '@limiteddissolve/track-processing'
import type { NativeTrackingPosition } from './native-location'
import type { ActivityType, TrackPoint } from './tracking-types'
import { MAX_ACCURACY_M, MIN_CONFIRMED_WALK_SPEED_KMH } from '@limiteddissolve/track-processing'

/**
 * Порог уверенности Activity Recognition, ниже которого сигнал устройства не учитываем.
 * Google регулярно отдаёт «unknown» и короткие перескоки с уверенностью 30-45.
 */
export const DEVICE_ACTIVITY_MIN_CONFIDENCE = 50
/** Окно наблюдений за устройством: короткие одиночные перескоки не должны менять состояние. */
export const DEVICE_ACTIVITY_WINDOW_MS = 90_000

export interface DeviceActivitySample {
  activity: ActivityType
  confidence: number
  tsUtc: number
}

export function isMatchingDeviceActivity(sample: DeviceActivitySample | null, activity: ActivityType): boolean {
  return sample !== null && sample.confidence >= DEVICE_ACTIVITY_MIN_CONFIDENCE && sample.activity === activity
}

export interface PositionUpdate {
  samplingIntervalMs?: number | null
  coords: {
    latitude: number
    longitude: number
    accuracy?: number | null
    altitude?: number | null
    heading?: number | null
    speed?: number | null
  }
  timestamp?: number
  activity?: string | null
  activityConfidence?: number | null
}

export interface NormalizedFix {
  ts: number
  lat: number
  lng: number
  altitude: number | null
  accuracy: number | null
  speed: number | null
  bearing: number | null
}

export interface ResolvedFixActivity {
  activity: ActivityType
  confidence: number
  speedMs: number
  deviceActivity: ActivityType | null
  deviceActivityConfidence: number | null
}

export function getFiniteNumber(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function getNonNegativeNumber(value: number | null | undefined): number | null {
  const number = getFiniteNumber(value)

  return number !== null && number >= 0 ? number : null
}

export function hasValidCoordinates(lat: number, lng: number): boolean {
  return Number.isFinite(lat)
    && Number.isFinite(lng)
    && Math.abs(lat) <= 90
    && Math.abs(lng) <= 180
}

export function hasAcceptableAccuracy(accuracy: number | null): boolean {
  return accuracy === null || (accuracy >= 0 && accuracy <= MAX_ACCURACY_M)
}

export function normalizePositionUpdate(position: PositionUpdate, lastPoint: TrackPoint | null): NormalizedFix | null {
  const ts = position.timestamp && position.timestamp > 0 ? position.timestamp : Date.now()
  const { latitude: lat, longitude: lng } = position.coords

  if ((lastPoint && ts <= lastPoint.tsUtc) || !hasValidCoordinates(lat, lng))
    return null

  const accuracy = getFiniteNumber(position.coords.accuracy)

  if (!hasAcceptableAccuracy(accuracy))
    return null

  return {
    ts,
    lat,
    lng,
    altitude: getFiniteNumber(position.coords.altitude),
    accuracy,
    speed: getNonNegativeNumber(position.coords.speed),
    bearing: getNonNegativeNumber(position.coords.heading),
  }
}

export function toPositionUpdate(position: NativeTrackingPosition): PositionUpdate | null {
  if (typeof position.latitude !== 'number' || typeof position.longitude !== 'number')
    return null

  return {
    coords: {
      latitude: position.latitude,
      longitude: position.longitude,
      accuracy: position.accuracy,
      altitude: position.altitude,
      speed: position.speed,
      heading: position.heading,
    },
    samplingIntervalMs: position.samplingIntervalMs,
    timestamp: position.timestamp || Date.now(),
    activity: position.activity,
    activityConfidence: position.activityConfidence,
  }
}

/**
 * Разбор сырого значения активности из Android Activity Recognition.
 * Возвращает null для неизвестных/служебных типов (Google отдаёт ещё TILTING, UNKNOWN,
 * EXITING_VEHICLE — они не описывают способ перемещения).
 */
export function normalizeDeviceActivity(raw: unknown, confidence: unknown): DeviceActivitySample | null {
  if (typeof raw !== 'string')
    return null

  const map: Record<string, ActivityType> = {
    still: 'still',
    walk: 'walk',
    on_foot: 'walk',
    running: 'walk',
    bike: 'bike',
    on_bicycle: 'bike',
    vehicle: 'vehicle',
    in_vehicle: 'vehicle',
  }
  const activity = map[raw.toLowerCase()]

  if (!activity)
    return null

  const conf = typeof confidence === 'number' && Number.isFinite(confidence) ? confidence : 0
  // Дополнительно принимаем шкалу 0..1, если плагин прислал её в долях
  const normalizedConf = conf > 0 && conf <= 1 ? Math.round(conf * 100) : Math.round(Math.min(100, Math.max(0, conf)))

  return { activity, confidence: normalizedConf, tsUtc: 0 }
}

/** Активность по скорости из окна фиксов: границы согласованы с пакетом @limiteddissolve/track-processing. */
export function estimateActivity(speedMs: number): ActivityType {
  const kmh = speedMs * 3.6

  if (kmh < MIN_CONFIRMED_WALK_SPEED_KMH)
    return 'still'

  if (kmh < 8)
    return 'walk' // Подтверждённое перемещение, включая медленную ходьбу.

  if (kmh < 30)
    return 'bike' // 8-30 км/ч

  if (kmh < 130)
    return 'vehicle' // 30-130 км/ч

  return 'rail' // свыше 130 км/ч
}

/**
 * Доверенная скорость текущего момента по окну фиксов.
 * Пока геометрия не подтвердила перемещение (прямое смещение окна не превышает
 * погрешность GPS), скорость равна нулю: устройство может писать «еду 25 км/ч»,
 * но стоящий телефон с дрожащими фиксами так и остаётся стоящим.
 */
export function trustedSpeedMs(evidence: ReturnType<typeof movementEvidence>, deviceSpeedMs: number | null): number {
  if (!evidence.credible)
    return 0

  // Заявленная скорость не может вдвое превышать подтверждённую геометрией окна.
  return Math.min(Math.max(deviceSpeedMs ?? 0, evidence.speedMs), evidence.speedMs * 2)
}
