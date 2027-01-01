import type { ComputedRef, Ref } from 'vue'
import type { DayData, RenderSegment } from '../models/types'
import type { ActivityType } from '~/shared/services/tracking/track-processing'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { haversineM, isTrackBreak } from '~/shared/services/tracking/track-processing'
import { upperTimeIndex } from '../lib/track-time-window'
import {
  ACTIVITY_COLORS,
  ACTIVITY_ICONS,
  ACTIVITY_LABELS,
  SPEED_BASE,
} from '../models/types'

export interface UseDayTrackPlaybackOptions {
  selectedDay: Ref<string>
  dayStart: ComputedRef<number>
  dayEnd: ComputedRef<number>
  dayData: Ref<DayData | null>
  renderSegments: ComputedRef<RenderSegment[]>
}

function resolveCurrentPoint(points: DayData['points'], index: number, time: number): DayData['points'][number] | null {
  const point = points[index]
  const next = index < points.length - 1 ? points[index + 1] : undefined

  // A measured fix keeps its known/manual label, even at the end of a recording.
  if (time === point.tsUtc)
    return point

  if (point.stop && time <= point.stop.endedAt)
    return point

  if (!next || isTrackBreak(point, next)) {
    return {
      ...point,
      stop: undefined,
      speed: null,
      activity: 'unknown',
      activitySource: 'automatic',
      activityConfidence: 0,
    }
  }

  const fraction = Math.max(0, Math.min(1, (time - point.tsUtc) / (next.tsUtc - point.tsUtc)))

  return {
    ...point,
    lat: point.lat + (next.lat - point.lat) * fraction,
    lng: point.lng + (next.lng - point.lng) * fraction,
    stop: undefined,
  }
}

function getRecordedSpeed(point: DayData['points'][number] | null): number | null {
  if (point?.stop)
    return 0

  if (point?.speed != null && point.speed >= 0)
    return point.speed * 3.6

  return null
}

function estimateSpeedFromPoints(points: DayData['points'] | undefined, index: number): number | null {
  if (!points || points.length < 2 || index < 0)
    return null

  const previous = points[Math.max(0, index - 1)]
  const current = points[index]
  const elapsedHours = (current.tsUtc - previous.tsUtc) / 3_600_000

  if (isTrackBreak(previous, current) || elapsedHours <= 0)
    return null

  const distanceMeters = haversineM(
    previous.lat,
    previous.lng,
    current.lat,
    current.lng,
  )

  return distanceMeters / 1000 / elapsedHours
}

export function useDayTrackPlayback(options: UseDayTrackPlaybackOptions) {
  const {
    selectedDay,
    dayStart,
    dayEnd,
    dayData,
    renderSegments,
  } = options

  const t = ref(0)
  const isPlaying = ref(false)
  const speedMultiplier = ref<number>(2)
  const isFollowCamera = ref(true)

  let raf = 0
  let lastTs = 0

  function tick(ts: number) {
    if (lastTs !== 0) {
      const delta = (ts - lastTs) * SPEED_BASE * speedMultiplier.value
      t.value = Math.min(t.value + delta, dayEnd.value)

      if (t.value >= dayEnd.value)
        isPlaying.value = false
    }

    lastTs = ts

    if (isPlaying.value)
      raf = requestAnimationFrame(tick)
  }

  watch(isPlaying, (playing) => {
    lastTs = 0

    if (playing) {
      if (t.value >= dayEnd.value)
        t.value = dayStart.value

      raf = requestAnimationFrame(tick)
    }
    else {
      cancelAnimationFrame(raf)
    }
  })

  onBeforeUnmount(() => {
    cancelAnimationFrame(raf)
  })

  watch(selectedDay, () => {
    t.value = 0
    isPlaying.value = false
  })

  watch(dayStart, (v) => {
    if (t.value === 0 && v > 0)
      t.value = v
  })

  function resetPlayback() {
    t.value = 0
    isPlaying.value = false
  }

  function stepSeconds(deltaSec: number) {
    t.value = Math.max(dayStart.value, Math.min(dayEnd.value, t.value + deltaSec * 1000))
  }

  function findPointIndexByTime(pts: DayData['points'], targetT: number): number {
    let low = 0
    let high = pts.length - 1
    let ans = 0

    while (low <= high) {
      const mid = (low + high) >> 1

      if (pts[mid].tsUtc <= targetT) {
        ans = mid
        low = mid + 1
      }
      else {
        high = mid - 1
      }
    }

    return ans
  }

  const currentSegment = computed(() =>
    renderSegments.value.find(s => s.metroRoute ? t.value > s.t0 && t.value < s.t1 : t.value >= s.t0 && t.value <= s.t1))

  const currentPointIndex = computed(() => {
    const pts = dayData.value?.points

    if (!pts || pts.length === 0)
      return -1

    return findPointIndexByTime(pts, t.value)
  })

  const estimatedSegment = computed(() => {
    const seg = currentSegment.value

    return seg?.metroRoute && t.value > seg.t0 && t.value < seg.t1 ? seg : undefined
  })
  const inGap = computed(() => {
    const pts = dayData.value?.points
    const index = currentPointIndex.value
    const point = pts?.[index]
    const next = pts?.[index + 1]

    return !!(point && next && point.tsUtc < t.value && (!point.stop || t.value > point.stop.endedAt)
      && isTrackBreak(point, next) && !estimatedSegment.value)
  })
  const currentPoint = computed<DayData['points'][0] | null>(() => {
    const pts = dayData.value?.points

    if (!pts || pts.length === 0)
      return null

    const idx = currentPointIndex.value

    if (idx < 0)
      return null

    const estimate = estimatedSegment.value

    if (estimate) {
      const i = upperTimeIndex(estimate.points, t.value)
      const a = estimate.points[i - 1]
      const b = estimate.points[i]

      if (a && b) {
        const k = (t.value - a.tsUtc) / (b.tsUtc - a.tsUtc)

        return {
          ...pts[idx],
          lat: a.lat + k * (b.lat - a.lat),
          lng: a.lng + k * (b.lng - a.lng),
          tsUtc: t.value,
          stop: undefined,
          speed: null,
          accuracy: null,
          activity: 'metro',
          activitySource: undefined,
          activityConfidence: undefined,
        }
      }
    }

    return resolveCurrentPoint(pts, idx, t.value)
  })

  const currentActivity = computed<ActivityType>(() => currentPoint.value?.activitySource === 'manual' ? currentPoint.value.activity : currentSegment.value?.activitySource === 'manual' ? currentSegment.value.activity : currentPoint.value?.stop ? 'still' : currentSegment.value?.activity || 'unknown')
  const currentActivityColor = computed(() => ACTIVITY_COLORS[currentActivity.value] || '#2196f3')
  const currentActivityIcon = computed(() => ACTIVITY_ICONS[currentActivity.value] || 'mdi:crosshairs-question')
  const currentActivityLabel = computed(() => estimatedSegment.value ? 'Метро · оценка' : inGap.value ? 'Пауза GPS' : ACTIVITY_LABELS[currentActivity.value] || 'Движение')

  const speedKmhFromPoints = computed(() => {
    if (inGap.value || estimatedSegment.value)
      return null

    const point = currentPoint.value
    const recorded = getRecordedSpeed(point)

    if (recorded !== null)
      return recorded

    // No inferred speed in a gap or across separate recordings.
    if (point?.activity === 'unknown' && t.value !== point.tsUtc)
      return null

    return estimateSpeedFromPoints(dayData.value?.points, currentPointIndex.value)
  })

  function skipToPrevMovement() {
    const pts = dayData.value?.points

    if (!pts || pts.length === 0)
      return

    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i]

      if (p.tsUtc < t.value - 2000 && (p.activity !== 'still' || (p.speed != null && p.speed > 0.5))) {
        t.value = p.tsUtc

        return
      }
    }

    t.value = dayStart.value
  }

  function skipToNextMovement() {
    const pts = dayData.value?.points

    if (!pts || pts.length === 0)
      return

    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]

      if (p.tsUtc > t.value + 2000 && (p.activity !== 'still' || (p.speed != null && p.speed > 0.5))) {
        t.value = p.tsUtc

        return
      }
    }

    t.value = dayEnd.value
  }

  return {
    t,
    isPlaying,
    speedMultiplier,
    isFollowCamera,
    currentSegment,
    estimatedSegment,
    inGap,
    currentActivity,
    currentActivityColor,
    currentActivityIcon,
    currentActivityLabel,
    currentPoint,
    speedKmhFromPoints,
    resetPlayback,
    stepSeconds,
    skipToPrevMovement,
    skipToNextMovement,
  }
}
