import type { ActivityCorrection, TrackQualityIssue } from '@limiteddissolve/track-processing'
import type { ComputedRef } from 'vue'
import type { MetroReview } from '../lib/track-metro'
import type { DayData, DayPoint } from '../models/types'
import { maxMetroPauseMs } from '@limiteddissolve/track-processing'
import { computed, ref, shallowRef, watch } from 'vue'
import { reviewMetroGaps } from '../lib/track-metro'

type Matcher = Parameters<typeof reviewMetroGaps>[3]

export function useMetroReview(
  points: () => DayPoint[] | undefined,
  issues: () => TrackQualityIssue[],
  corrections: ComputedRef<ActivityCorrection[] | undefined>,
  publicRoutes: () => DayData['publicMetroRoutes'],
) {
  const matcher = shallowRef<Matcher>()
  const error = ref(false)
  const loading = ref(false)
  const needed = computed(() => !publicRoutes() && issues().some(i => i.kind === 'pause'
    && !i.positionJump && i.endedAt - i.startedAt >= 45_000 && i.endedAt - i.startedAt <= maxMetroPauseMs))
  async function load() {
    if (!needed.value || loading.value || matcher.value)
      return

    loading.value = true
    error.value = false

    try {
      matcher.value = (await import('@limiteddissolve/track-processing/src/metro-catalog')).matchMetroGap
    }
    catch {
      error.value = true
    }
    finally { loading.value = false }
  }
  watch(needed, load, { immediate: true })
  const items = computed(() => {
    const shared = publicRoutes()

    if (shared)
      return new Map<number, MetroReview>(shared.map(r => [r.startedAt, { routes: [r.metroRoute], supported: true, readOnly: true }]))

    if (!needed.value || (!matcher.value && !corrections.value?.some(c => c.metroRoute)))
      return

    return reviewMetroGaps(
      points() ?? [],
      issues(),
      corrections.value ?? [],
      matcher.value,
    )
  })

  return { items, error: computed(() => needed.value && error.value), loading, load }
}
