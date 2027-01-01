import type { DaySummary } from '../models/types'
import { useEventListener } from '@vueuse/core'
import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { formatActivityDay, formatActivityDistance, formatActivityDuration, formatActivityTime, movingTime } from '~/components/03.domain/activity-day-summary/format'
import { useCalendarDay } from '~/shared/composables/use-calendar-day'
import { useConnectivity } from '~/shared/lib/connectivity'
import { trackingService } from '~/shared/services/database/tracking.service'
import { summaryRevision } from '~/shared/services/tracking/summary-events'
import { trackingOwner, trackingStorageKey } from '~/shared/services/tracking/tracking-owner'

interface Snapshot {
  day: string
  savedAt: number
  revision: string
  latestDay?: string | null
  items: DaySummary[]
}

function readSnapshot(key: string, day: string): Snapshot | null {
  try {
    const saved: Snapshot | null = JSON.parse(localStorage.getItem(key) ?? 'null')

    if (saved?.day === day && Number.isFinite(saved.savedAt) && Array.isArray(saved.items)
      && saved.items.every(item => item && Array.isArray(item.byActivity) && Number.isFinite(item.totalDistanceM))) {
      return saved
    }
  }
  catch {
    // Invalid or unavailable storage must not block a live request.
  }

  return null
}

const deviceZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone

export function useActivityTracking() {
  const { isOnline } = useConnectivity()
  const selectedDays = ref(14)
  const timeZone = ref(deviceZone())
  const todayUtc = useCalendarDay(timeZone)
  const owner = ref(trackingOwner())
  const cacheKey = computed(() => `${trackingStorageKey('gps-overview-v4', owner.value)}:${timeZone.value}:${selectedDays.value}`)
  const period = computed(() => `${cacheKey.value}:${todayUtc.value}`)
  const snapshot = ref<Snapshot | null>(null)
  const isRefreshing = ref(false)
  const loadError = ref<string | null>(null)
  const summaries = computed(() => snapshot.value?.items ?? [])
  const isLoading = computed(() => !snapshot.value && !loadError.value)
  const updatedAt = computed(() => snapshot.value?.savedAt
    ? new Date(snapshot.value.savedAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short', timeZone: timeZone.value })
    : '')
  const overallDistanceM = computed(() => summaries.value.reduce((sum, s) => sum + s.totalDistanceM, 0))
  const overallDurationMs = computed(() => summaries.value.reduce((sum, s) => sum + movingTime(s), 0))
  const restDurationMs = computed(() => summaries.value.reduce((sum, s) => sum + (s.byActivity.find(a => a.activity === 'still')?.durationMs ?? 0), 0))
  const activeDaysCount = computed(() => summaries.value.filter(s => s.hasData && movingTime(s) > 0).length)
  const recordedDays = computed(() => summaries.value.filter(s => s.hasData))
  const hasAnyData = computed(() => recordedDays.value.length > 0)
  const isPlayerOpen = ref(false)
  const playerDayUtc = ref(todayUtc.value)
  const reviewOnOpen = ref(false)
  let request: AbortController | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  function preserveSnapshot(key: string, data: Snapshot) {
    snapshot.value = data

    if (!owner.value)
      return

    try {
      localStorage.setItem(key, JSON.stringify(data))
    }
    catch {
      // Keep the fresh snapshot in memory.
    }
  }

  async function loadSummaries() {
    clearTimeout(timer)
    request?.abort()
    const current = new AbortController()
    request = current
    const id = owner.value
    const key = cacheKey.value
    const day = todayUtc.value
    const revision = summaryRevision(id)
    const stale = () => current.signal.aborted || id !== trackingOwner() || day !== todayUtc.value
    isRefreshing.value = true
    loadError.value = null

    try {
      if (!isOnline.value) {
        loadError.value = 'Нет подключения к серверу'

        return
      }

      const { summaries: items, latestDay } = await trackingService.getSummaries(selectedDays.value, timeZone.value, current.signal)

      if (stale())
        return

      preserveSnapshot(key, {
        savedAt: Date.now(),
        day,
        revision,
        items,
        latestDay,
      })
    }
    catch {
      if (!stale()) {
        snapshot.value ??= id ? readSnapshot(key, day) : null
        loadError.value = 'Не удалось обновить историю'
      }
    }
    finally {
      if (request === current)
        isRefreshing.value = false
    }
  }

  function restore() {
    const cached = owner.value && readSnapshot(cacheKey.value, todayUtc.value)
    snapshot.value = cached && (!isOnline.value || cached.revision === summaryRevision(owner.value)) ? cached : null
    void loadSummaries()
  }
  function scheduleRefresh() {
    clearTimeout(timer)
    timer = setTimeout(loadSummaries, 300)
  }
  function resume() {
    if (document.visibilityState === 'hidden')
      return

    timeZone.value = deviceZone()
    scheduleRefresh()
  }
  function setDaysRange(days: number) {
    selectedDays.value = days
  }
  function isToday(dayUtc: string) {
    return dayUtc === todayUtc.value
  }
  function openDayReview(dayUtc: string) {
    openDayOnMap(dayUtc, true)
  }
  function openDayOnMap(dayUtc: string, review = false) {
    reviewOnOpen.value = review
    playerDayUtc.value = dayUtc
    isPlayerOpen.value = true
  }
  function openMemories(preferToday = false) {
    openDayOnMap(preferToday ? todayUtc.value : recordedDays.value[0]?.dayUtc ?? snapshot.value?.latestDay ?? todayUtc.value)
  }
  function closePlayer() {
    isPlayerOpen.value = false
    reviewOnOpen.value = false
  }

  watch(period, restore, { flush: 'sync' })
  watch(isOnline, loadSummaries)
  function updateOwner() {
    const current = trackingOwner()

    if (owner.value === current)
      return

    closePlayer()
    owner.value = current
  }
  useEventListener(window, 'tracking-owner-changed', updateOwner)
  useEventListener(window, 'tracking-summaries-changed', scheduleRefresh)
  useEventListener(window, 'storage', (event) => {
    if (event.key === 'auth_user' || event.key === null)
      updateOwner()

    if (event.key === trackingStorageKey('gps-summary-revision', owner.value))
      scheduleRefresh()
  })
  useEventListener(window, 'focus', resume)
  useEventListener(document, 'visibilitychange', resume)
  onMounted(restore)
  onScopeDispose(() => {
    clearTimeout(timer)
    request?.abort()
  })

  return {
    period,
    timeZone,
    selectedDays,
    isLoading,
    isRefreshing,
    loadError,
    updatedAt,
    summaries,
    overallDistanceM,
    overallDurationMs,
    restDurationMs,
    activeDaysCount,
    recordedDays,
    hasAnyData,
    todayUtc,
    isPlayerOpen,
    playerDayUtc,
    loadSummaries,
    refresh: loadSummaries,
    scheduleRefresh,
    setDaysRange,
    isToday,
    formatDay: (dayUtc: string) => formatActivityDay(dayUtc, isToday(dayUtc)),
    formatDistance: formatActivityDistance,
    formatDuration: formatActivityDuration,
    formatTime: (ts: number | null) => formatActivityTime(ts, timeZone.value),
    reviewOnOpen,
    openDayReview,
    openDayOnMap,
    openMemories,
    closePlayer,
  }
}
