import type { Ref } from 'vue'
import type { Coordinate, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import { useStorage } from '@vueuse/core'
import { computed, markRaw, ref, watch } from 'vue'
import { getRoutingInput, resolveRoadGeometries } from '~/components/03.domain/trip-info/lib/road-routes'
import { useConnectivity } from '~/shared/lib/connectivity'
import { disablePublicRouting } from '~/shared/services/geo/routing.service'

export function useRoadRoutesPreference() {
  return useStorage('trip-map:road-routes', true)
}

interface RoadRouteOptions {
  mode?: 'cache-only' | 'cache-first'
  priority?: (route: MapRoute) => boolean
  fetchEnabled?: Readonly<Ref<boolean>>
  tripId?: () => string | undefined
}

export function useTripMapRoadRoutes(routes: Readonly<Ref<MapRoute[]>>, enabled: Readonly<Ref<boolean>>, { mode = 'cache-first', priority, fetchEnabled, tripId }: RoadRouteOptions = {}) {
  const { isOnline } = useConnectivity()
  const canFetch = computed(() => fetchEnabled?.value ?? true)
  function policy(allowFetch: boolean, retry?: string) {
    if (mode === 'cache-only' || disablePublicRouting.value)
      return 'cache-only'

    return isOnline.value && (allowFetch || retry) ? 'cache-first' : 'sync-only'
  }

  const geometries = new Map<string, Coordinate[]>()
  const metrics = new Map<string, { distance: number, duration: number }>()
  const resolvedCount = ref(0)
  const retryId = ref<string>()
  const retrySequence = ref(0)
  const completed = ref(0)
  const total = ref(0)
  const isRouting = computed(() => completed.value < total.value)
  const entries = computed(() => enabled.value
    ? routes.value.map(route => ({ route, input: getRoutingInput(route) }))
    : [])

  const displayRoutes = computed(() => {
    if (!enabled.value || !resolvedCount.value)
      return routes.value

    return entries.value.map(({ route, input }) => {
      const geometry = input && geometries.get(input.key)

      if (!input || !geometry)
        return route

      return {
        ...route,
        geometry: markRaw(geometry),
        isDirect: false,
        source: 'road' as const,
        ...metrics.get(input.key),
      }
    })
  })

  const hasResolvedRoutes = computed(() => displayRoutes.value.some((t, i) => t !== routes.value[i]))
  const hasUnresolvedRoutes = computed(() => entries.value.some(({ input, route }, i) => input && displayRoutes.value[i] === route))

  watch([entries, canFetch, retrySequence, isOnline, disablePublicRouting, () => tripId?.()], async ([currentEntries, allowFetch, attempt], previous, onCleanup) => {
    const single = previous.length && previous[2] !== attempt && !isRouting.value ? retryId.value : undefined
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    const pending = new Map(currentEntries.flatMap(({ route, input }) =>
      (!single || route.id === single) && input && !geometries.has(input.key) ? [[input.key, input] as const] : []))

    const requestPolicy = policy(allowFetch, single)
    const byKey = requestPolicy === 'cache-first' ? new Map(currentEntries.map(e => [e.input?.key, e.route])) : undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    onCleanup(() => clearTimeout(timer))
    await resolveRoadGeometries(
      pending,
      geometries,
      controller.signal,
      requestPolicy,
      (done, count) => {
        completed.value = done
        total.value = count

        if (done === count) {
          clearTimeout(timer)
          resolvedCount.value = geometries.size
        }
        else if (geometries.size !== resolvedCount.value) {
          timer ??= setTimeout(() => {
            resolvedCount.value = geometries.size
            timer = undefined
          }, 120)
        }
      },
      metrics,
      (key) => {
        const route = byKey?.get(key)

        return !!route && (retryId.value === route.id || !!priority?.(route))
      },
      tripId?.(),
    )
  }, { immediate: true })

  return {
    displayRoutes,
    metrics,
    retry(id: string) {
      retryId.value = id
      retrySequence.value++
    },
    isRouting,
    completed,
    total,
    hasResolvedRoutes,
    hasUnresolvedRoutes,
    isOnline,
  }
}
