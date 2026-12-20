import type { Ref } from 'vue'
import type { Coordinate, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import { useStorage } from '@vueuse/core'
import { computed, ref, shallowReactive, watch } from 'vue'
import { getRoutingInput, resolveRoadGeometries } from '~/components/03.domain/trip-info/lib/road-routes'
import { useConnectivity } from '~/shared/lib/connectivity'

export function useRoadRoutesPreference() {
  return useStorage('trip-map:road-routes', true)
}

export function useTripMapRoadRoutes(routes: Readonly<Ref<MapRoute[]>>, enabled: Readonly<Ref<boolean>>, mode: 'cache-only' | 'cache-first' = 'cache-first') {
  const { isOnline } = useConnectivity()
  const canFetch = computed(() => mode === 'cache-first' && isOnline.value)
  const geometries = shallowReactive(new Map<string, Coordinate[]>())
  const completed = ref(0)
  const total = ref(0)
  const isRouting = computed(() => completed.value < total.value)
  const entries = computed(() => enabled.value
    ? routes.value.map(route => ({ route, input: getRoutingInput(route) }))
    : [])

  const displayRoutes = computed(() => {
    if (!enabled.value)
      return routes.value

    return entries.value.map(({ route, input }) => {
      const geometry = input && geometries.get(input.key)

      return geometry ? { ...route, geometry, isDirect: false } : route
    })
  })

  const hasResolvedRoutes = computed(() => enabled.value && entries.value.some(({ input }) => input && geometries.has(input.key)))
  const hasUnresolvedRoutes = computed(() => enabled.value && entries.value.some(({ input }) => input && !geometries.has(input.key)))

  watch([entries, canFetch], async ([currentEntries, allowFetch], _previous, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    const pending = new Map(currentEntries.flatMap(({ input }) =>
      input && !geometries.has(input.key) ? [[input.key, input] as const] : []))

    await resolveRoadGeometries(
      pending,
      geometries,
      controller.signal,
      allowFetch,
      (done, count) => {
        completed.value = done
        total.value = count
      },
    )
  }, { immediate: true })

  return {
    displayRoutes,
    isRouting,
    completed,
    total,
    hasResolvedRoutes,
    hasUnresolvedRoutes,
    isOnline,
  }
}
