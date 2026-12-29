import type { MapRoute } from '../src/components/03.domain/trip-info/geolocation-section/models/types'
import { until } from '@vueuse/core'
import { afterEach, expect, it, mock } from 'bun:test'
import { IDBFactory } from 'fake-indexeddb'
import { effectScope, nextTick, ref, shallowRef } from 'vue'
import { useTripMapRoadRoutes } from '../src/components/03.domain/trip-info/composables/use-trip-map-road-routes'
import { disablePublicRouting, routingService } from '../src/shared/services/geo/routing.service'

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

it('reuses trip geometry for a day without requesting uncached routes', async () => {
  const previousDB = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: new IDBFactory() })
  const fetchMock = mock(async () => routeResponse())
  globalThis.fetch = Object.assign(fetchMock, { preconnect: originalFetch.preconnect })
  const tripScope = effectScope()
  const dayScope = effectScope()

  try {
    const original = route('walk', 'foot', 100.31)
    const trip = tripScope.run(() => useTripMapRoadRoutes(shallowRef([{ ...original, dayId: 'day-1' }]), ref(true)))!
    await until(trip.isRouting).toBe(false, { timeout: 2500, throwOnTimeout: true })
    const geometry = trip.displayRoutes.value[0].geometry
    expect(geometry).toHaveLength(3)
    tripScope.stop()
    fetchMock.mockClear()

    const differentMode = route('drive', 'car', 100.31)
    const differentPoints = route('other', 'foot', 100.32)
    const routes = shallowRef([original, differentMode, differentPoints])
    const expanded = ref(false)
    const day = dayScope.run(() => useTripMapRoadRoutes(routes, expanded, { mode: 'cache-only' }))!
    expect(day.displayRoutes.value).toBe(routes.value)

    expanded.value = true
    await nextTick()
    await until(day.isRouting).toBe(false, { timeout: 1000, throwOnTimeout: true })
    expect(day.displayRoutes.value[0]).toEqual({
      ...original,
      geometry,
      isDirect: false,
      source: 'road',
      distance: 9600,
      duration: 600,
    })
    expect(day.displayRoutes.value[1]).toBe(differentMode)
    expect(day.displayRoutes.value[2]).toBe(differentPoints)
    expect(original.geometry).toBeUndefined()
    expect(fetchMock).not.toHaveBeenCalled()
  }
  finally {
    tripScope.stop()
    dayScope.stop()

    if (previousDB)
      Object.defineProperty(globalThis, 'indexedDB', previousDB)
    else
      Reflect.deleteProperty(globalThis, 'indexedDB')
  }
})

it('prioritizes the viewport and retries only the chosen failed segment', async () => {
  const calls: string[] = []
  const fetchMock = mock(async (url: RequestInfo | URL) => {
    calls.push(new URL(String(url)).pathname.split('/')[1])

    return calls.length === 3 ? routeResponse() : Response.json({ code: 'NoRoute' })
  })
  globalThis.fetch = Object.assign(fetchMock, { preconnect: originalFetch.preconnect })
  const scope = effectScope()

  try {
    const input = shallowRef([route('far', 'foot', 82), route('near', 'car', 83)])
    const state = scope.run(() => useTripMapRoadRoutes(input, ref(true), { priority: t => t.id === 'near' }))!
    await until(state.isRouting).toBe(false, { timeout: 4500, throwOnTimeout: true })
    expect(calls).toEqual(['routed-car', 'routed-foot'])
    state.retry('near')
    await nextTick()
    await until(state.isRouting).toBe(false, { timeout: 3000, throwOnTimeout: true })
    expect(calls).toEqual(['routed-car', 'routed-foot', 'routed-car'])
    expect([...state.metrics.values()]).toEqual([{ distance: 9600, duration: 600 }])
    expect(state.hasUnresolvedRoutes.value).toBe(true)
  }
  finally {
    scope.stop()
  }
})

it('defers cold network requests until the trip is explicitly prepared', async () => {
  const fetchMock = mock(async () => routeResponse())
  globalThis.fetch = Object.assign(fetchMock, { preconnect: originalFetch.preconnect })
  const scope = effectScope()

  try {
    const fetchEnabled = ref(false)
    const input = shallowRef([route('deferred', 'car', 79)])
    const state = scope.run(() => useTripMapRoadRoutes(input, ref(true), { fetchEnabled }))!
    await until(state.isRouting).toBe(false, { timeout: 2000, throwOnTimeout: true })
    expect(fetchMock).not.toHaveBeenCalled()
    expect(state.hasUnresolvedRoutes.value).toBe(true)
    fetchEnabled.value = true
    await nextTick()
    await until(state.isRouting).toBe(false, { timeout: 3000, throwOnTimeout: true })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(state.hasResolvedRoutes.value).toBe(true)
  }
  finally {
    scope.stop()
  }
})

it('keeps coordinates local on a cache miss when public routing is disabled', async () => {
  const request = mock(async () => routeResponse())
  globalThis.fetch = Object.assign(request, { preconnect: originalFetch.preconnect })
  const scope = effectScope()
  const original = route('private', 'car', 96)
  const previous = disablePublicRouting.value
  disablePublicRouting.value = true

  try {
    const state = scope.run(() => useTripMapRoadRoutes(shallowRef([original]), ref(true)))!
    await until(state.isRouting).toBe(false, { timeout: 1000, throwOnTimeout: true })
    expect(state.displayRoutes.value[0]).toBe(original)
    const result = await routingService.calculateRoute(original.points, 'car')
    expect(result.isDirect).toBe(true)
    expect(request).not.toHaveBeenCalled()
  }
  finally {
    scope.stop()
    disablePublicRouting.value = previous
  }
})
