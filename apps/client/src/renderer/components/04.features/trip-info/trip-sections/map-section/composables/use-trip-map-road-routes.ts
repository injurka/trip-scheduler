import type { Ref } from 'vue'
import type { Coordinate, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import { promiseTimeout, useStorage } from '@vueuse/core'
import { computed, ref, shallowReactive, watch } from 'vue'
import { useConnectivity } from '~/shared/lib/connectivity'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'
import { readRoadGeometries, saveRoadGeometry } from '~/shared/services/geo/road-geometry-cache'
import { usePrivateOsrm } from '~/shared/services/geo/routing-provider'
import { routingService } from '~/shared/services/geo/routing.service'

// The public FOSSGIS routing service allows at most one request per second.
let nextRequestAt = 0
const cachePrefix = computed(() => usePrivateOsrm.value ? 'private:' : '')

function getRoutingInput(route: MapRoute) {
  const mode = route.transportMode ?? 'foot'

  if (mode === 'transit' || (!route.isDirect && (route.geometry?.length ?? 0) >= 2))
    return null

  const coordinates = route.points.map(point => point.coordinates)

  if (coordinates.length < 2 || !coordinates.every(isValidCoordinate))
    return null

  const [start] = coordinates

  if (coordinates.every(([lng, lat]) => lng === start[0] && lat === start[1]))
    return null

  return { mode, coordinates, key: cachePrefix.value + JSON.stringify([mode, coordinates]) }
}

async function waitForPublicSlot(batchSignal: AbortSignal) {
  while (!batchSignal.aborted && nextRequestAt > Date.now())
    await promiseTimeout(nextRequestAt - Date.now())

  if (!batchSignal.aborted)
    nextRequestAt = Date.now() + 1000
}

async function fetchRoadGeometry(input: NonNullable<ReturnType<typeof getRoutingInput>>, batchSignal: AbortSignal) {
  if (!usePrivateOsrm.value)
    await waitForPublicSlot(batchSignal)

  if (batchSignal.aborted)
    return

  const signal = AbortSignal.any([batchSignal, AbortSignal.timeout(10000)])

  try {
    const result = await routingService.calculateRoute(input.coordinates, input.mode, signal)

    if (!signal.aborted && !result.isDirect && result.geometry.length >= 2 && result.geometry.every(isValidCoordinate))
      return result.geometry
  }
  catch (error) {
    if (!signal.aborted)
      console.warn('[TripMap] Could not calculate road geometry:', error)
  }
}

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
    total.value = 0
    completed.value = 0

    const pending = new Map(currentEntries.flatMap(({ input }) =>
      input && !geometries.has(input.key) ? [[input.key, input] as const] : []))

    if (!pending.size)
      return

    total.value = pending.size
    const cached = await readRoadGeometries([...pending.keys()])

    if (controller.signal.aborted)
      return

    for (const [key, geometry] of cached) {
      geometries.set(key, geometry)
      pending.delete(key)
    }

    total.value = allowFetch ? pending.size : 0

    if (!allowFetch)
      return

    for (const [key, input] of pending) {
      const geometry = await fetchRoadGeometry(input, controller.signal)

      if (controller.signal.aborted)
        break

      if (geometry) {
        geometries.set(key, geometry)
        void saveRoadGeometry(key, geometry)
      }

      completed.value++
    }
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
