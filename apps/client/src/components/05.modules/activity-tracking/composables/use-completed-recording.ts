import type { Ref } from 'vue'
import type { DaySummary } from '../models/types'
import { calendarDay, calendarDayBounds } from '@limiteddissolve/track-processing'
import { useEventListener } from '@vueuse/core'
import { computed, ref, shallowRef, watch } from 'vue'
import { useConnectivity } from '~/shared/lib/connectivity'
import { trackingService } from '~/shared/services/database/tracking.service'
import { geotrack } from '~/shared/services/tracking/geotrack-client'
import { trackingOwner, trackingStorageKey } from '~/shared/services/tracking/tracking-owner'
import { useTrackingStore } from '~/shared/store/tracking.store'
import { reviewPending } from '../lib/review-pending'

export type CompletedReview
  = | { state: 'loading' | 'no-fix' | 'offline' | 'storage' | 'error' }
    | { state: 'pending' | 'ready', summary: DaySummary }

async function checkDay(
  date: string,
  zone: string,
  lastFixTsUtc: number,
  online: boolean,
  pending: boolean,
  signal: AbortSignal,
): Promise<CompletedReview> {
  if (pending || !online) {
    const { from, to } = calendarDayBounds(date, zone)
    const points = await geotrack.localPoints(from.getTime(), to.getTime())
    signal.throwIfAborted()

    if (points.length)
      return { state: 'pending', summary: await reviewPending({ day: date, points }, signal) }
  }

  if (!online)
    return { state: 'offline' }

  const { summary } = await trackingService.getDaySummary(date, zone, signal)

  return summary.hasData && summary.dayUtc === date && summary.review && (summary.lastPointTs ?? 0) >= Math.round(lastFixTsUtc)
    ? { state: 'ready', summary }
    : { state: 'error' }
}

export function useCompletedRecording(timeZone: Ref<string>) {
  const store = useTrackingStore()
  const { isOnline } = useConnectivity()
  const result = shallowRef<CompletedReview>()
  const revision = ref(0)
  const recording = computed(() => {
    const last = store.completedRecording

    return last && !store.isRunning && last.ownerId === store.ownerId && last.ownerId === trackingOwner() ? last : null
  })
  const day = computed(() => recording.value?.lastFixTsUtc ? calendarDay(recording.value.lastFixTsUtc, timeZone.value) : '')
  const storageFailure = computed(() => Boolean(store.storageError || store.pendingWrites))
  const queued = computed(() => store.unsentCount > 0)

  function dismiss() {
    store.completedRecording = null
  }
  function refresh() {
    revision.value++
  }
  useEventListener(window, 'tracking-owner-changed', dismiss)
  useEventListener(window, 'tracking-summaries-changed', refresh)
  useEventListener(window, 'storage', (e) => {
    if ((e.key === 'auth_user' || e.key === null) && store.ownerId !== trackingOwner())
      dismiss()

    if (e.key === trackingStorageKey('gps-summary-revision', store.ownerId))
      refresh()
  })

  // A transition to stopped, queue drain or explicit invalidation triggers one check.
  // Periodic telemetry polls don't change any of these keys.
  watch([recording, day, timeZone, isOnline, queued, storageFailure, revision], async ([last, date, zone, online, pending, unsafe], _, cleanup) => {
    if (!last) {
      result.value = undefined

      return
    }

    if (unsafe || !date || !last.lastFixTsUtc) {
      result.value = { state: unsafe ? 'storage' : 'no-fix' }

      return
    }

    const controller = new AbortController()
    const { signal } = controller
    cleanup(() => controller.abort())
    const current = () => !signal.aborted && last.ownerId === trackingOwner() && last === recording.value
    result.value = { state: 'loading' }

    try {
      const review = await checkDay(
        date,
        zone,
        last.lastFixTsUtc,
        online,
        pending,
        signal,
      )

      if (current())
        result.value = review
    }
    catch {
      if (current())
        result.value = { state: 'error' }
    }
  }, { immediate: true })

  return { result, day, refresh, dismiss }
}
