import type { Ref } from 'vue'
import type { Coordinate, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import { promiseTimeout } from '@vueuse/core'
import { computed, ref, shallowReactive, watch } from 'vue'
import { useConnectivity } from '~/shared/lib/connectivity'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'
import { routingService } from '~/shared/services/geo/routing.service'

// The public FOSSGIS routing service allows at most one request per second.
let nextRequestAt = 0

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

  return { mode, coordinates, key: JSON.stringify([mode, coordinates]) }
}

async function fetchRoadGeometry(input: NonNullable<ReturnType<typeof getRoutingInput>>, batchSignal: AbortSignal) {
  while (!batchSignal.aborted && nextRequestAt > Date.now())
    await promiseTimeout(nextRequestAt - Date.now())

  if (batchSignal.aborted)
    return

  nextRequestAt = Date.now() + 1000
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

export function useTripMapRoadRoutes(routes: Readonly<Ref<MapRoute[]>>, enabled: Readonly<Ref<boolean>>) {
  const { isOnline } = useConnectivity()
  const geometries = shallowReactive(new Map<string, Coordinate[]>())
  const isRouting = ref(false)
  const entries = computed(() => routes.value.map(route => ({ route, input: getRoutingInput(route) })))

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

  watch([entries, enabled, isOnline], async ([currentEntries, active, online], _previous, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    isRouting.value = false

    if (!active || !online)
      return

    const pending = new Map(currentEntries.flatMap(({ input }) =>
      input && !geometries.has(input.key) ? [[input.key, input] as const] : []))

    if (!pending.size)
      return

    isRouting.value = true

    try {
      for (const [key, input] of pending) {
        const geometry = await fetchRoadGeometry(input, controller.signal)

        if (controller.signal.aborted)
          break

        if (geometry)
          geometries.set(key, geometry)
      }
    }
    finally {
      if (!controller.signal.aborted)
        isRouting.value = false
    }
  }, { immediate: true })

  return {
    displayRoutes,
    isRouting,
    hasResolvedRoutes,
    hasUnresolvedRoutes,
    isOnline,
  }
}
