import type { MapRoute } from '../src/renderer/components/03.domain/trip-info/geolocation-section/models/types'
import { until } from '@vueuse/core'
import { afterEach, expect, it, mock } from 'bun:test'
import { effectScope, nextTick, ref, shallowRef } from 'vue'
import { useTripMapRoadRoutes } from '../src/renderer/components/04.features/trip-info/trip-sections/map-section/composables/use-trip-map-road-routes'

const originalFetch = globalThis.fetch
function routeResponse() {
  return Response.json({
    code: 'Ok',
    routes: [{ geometry: '_p~iF~ps|U_ulLnnqC_mqNvxq`@', distance: 9600, duration: 600 }],
  })
}

function route(id: string, transportMode: MapRoute['transportMode'], longitude = 101.69): MapRoute {
  return {
    id,
    title: id,
    transportMode,
    isVisible: true,
    points: [
      { id: 'a', coordinates: [longitude, 3.14], type: 'start' },
      { id: 'b', coordinates: [longitude + 0.02, 3.15], type: 'end' },
    ],
  }
}

afterEach(() => {
  globalThis.fetch = originalFetch
})

it('draws road geometry in each supported mode and restores the original routes when disabled', async () => {
  const urls: string[] = []
  const fetchMock = mock(async (url: RequestInfo | URL) => {
    urls.push(String(url))

    return routeResponse()
  })
  globalThis.fetch = Object.assign(fetchMock, { preconnect: originalFetch.preconnect })
  const foot = route('foot', 'foot')
  const car = { ...route('auto', 'car'), geometry: foot.points.map(point => point.coordinates), isDirect: true }
  const bike = route('bike', 'bike')
  const transit = route('metro', 'transit')
  const track = { ...route('track', 'foot'), geometry: [[101.69, 3.14], [101.7, 3.145], [101.71, 3.15]] as MapRoute['geometry'] }
  const routes = shallowRef([foot, car, bike, transit, track])
  const enabled = ref(true)
  const scope = effectScope()

  try {
    const state = scope.run(() => useTripMapRoadRoutes(routes, enabled))!
    expect(state.displayRoutes.value).toEqual(routes.value)
    await until(state.isRouting).toBe(false, { timeout: 4500, throwOnTimeout: true })

    expect(urls.map(url => new URL(url).pathname.split('/')[1])).toEqual(['routed-foot', 'routed-car', 'routed-bike'])
    expect(state.displayRoutes.value.slice(0, 3).every(item => item.geometry?.length === 3 && !item.isDirect)).toBe(true)
    expect(state.displayRoutes.value[3]).toBe(transit)
    expect(state.displayRoutes.value[4]).toBe(track)
    expect(foot.geometry).toBeUndefined()
    expect(car.isDirect).toBe(true)

    enabled.value = false
    await nextTick()
    expect(state.displayRoutes.value).toBe(routes.value)

    enabled.value = true
    await nextTick()
    expect(state.displayRoutes.value[0].geometry).toHaveLength(3)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  }
  finally {
    scope.stop()
  }
})

it('abandons pending work when disabled and keeps the original line if routing is unavailable', async () => {
  const requested = shallowRef<AbortSignal | null>(null)
  const fetchMock = mock((_url: RequestInfo | URL, init?: RequestInit) => {
    if (requested.value)
      return Promise.resolve(Response.json({ code: 'NoRoute' }))

    requested.value = init?.signal ?? null

    return new Promise<Response>((resolve) => {
      requested.value?.addEventListener('abort', () => resolve(routeResponse()), { once: true })
    })
  })
  globalThis.fetch = Object.assign(fetchMock, { preconnect: originalFetch.preconnect })
  const original = route('missing', 'foot', 103.82)
  const routes = shallowRef([original])
  const enabled = ref(true)
  const scope = effectScope()

  try {
    const state = scope.run(() => useTripMapRoadRoutes(routes, enabled))!
    await until(requested).toBeTruthy({ timeout: 2500, throwOnTimeout: true })

    enabled.value = false
    await nextTick()
    expect(requested.value?.aborted).toBe(true)
    expect(state.displayRoutes.value).toBe(routes.value)

    enabled.value = true
    await nextTick()
    await until(state.isRouting).toBe(false, { timeout: 2500, throwOnTimeout: true })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(state.displayRoutes.value[0]).toBe(original)
    expect(state.hasUnresolvedRoutes.value).toBe(true)
  }
  finally {
    scope.stop()
  }
})
