import type { MapPoint } from '../src/renderer/components/03.domain/trip-info/geolocation-section/models/types'
import { afterEach, describe, expect, it, mock } from 'bun:test'
import { ref } from 'vue'
import { routingService } from '../src/renderer/shared/services/geo/routing.service'

mock.module('../src/renderer/shared/composables/use-toast', () => ({ useToast: () => ({ error: () => {} }) }))
mock.module('../src/renderer/shared/services/geo', () => ({ routingService, nominatimService: {} }))
const { useGeolocationRoutes } = await import('../src/renderer/components/03.domain/trip-info/geolocation-section/composables/use-geolocation-routes')

const originalFetch = globalThis.fetch
const points: MapPoint[] = [{ id: 'a', coordinates: [121.545997, 25.151367], type: 'start' }, { id: 'b', coordinates: [121.5249762, 25.0842798], type: 'end' }]
const response = (duration: number) => new Response(JSON.stringify({ code: 'Ok', routes: [{ geometry: '_p~iF~ps|U_ulLnnqC_mqNvxq`@', distance: 9600, duration }] }))
afterEach(() => {
  globalThis.fetch = originalFetch
})

describe('route mode changes', () => {
  it('keeps saved transit geometry without requesting an auto route', async () => {
    const urls: string[] = []
    const fetchReplacement = mock(async (url) => {
      urls.push(String(url))

      return response(600)
    })
    globalThis.fetch = Object.assign(fetchReplacement, { preconnect: originalFetch.preconnect })
    const state = useGeolocationRoutes(ref(undefined))
    const legacyPoints: MapPoint[] = points.map(p => ({ ...p, coordinates: [p.coordinates[0] + 0.02, p.coordinates[1]] }))
    await state.setInitialRoutes([{
      id: 'legacy',
      title: 'A → B',
      points: legacyPoints,
      transportMode: 'transit',
      geometry: [[121, 25], [122, 26]],
      isVisible: true,
    }])
    expect(state.routes.value[0]?.transportMode).toBe('transit')
    expect(state.routes.value[0]?.geometry).toEqual([[121, 25], [122, 26]])
    expect(urls).toHaveLength(0)
  })

  it('switches foot → car immediately and keeps the mode on reload', async () => {
    const urls: string[] = []
    const fetchReplacement = mock(async (url) => {
      urls.push(String(url))

      return response(600)
    })
    globalThis.fetch = Object.assign(fetchReplacement, { preconnect: originalFetch.preconnect })
    const state = useGeolocationRoutes(ref(undefined))
    await state.setInitialRoutes([{
      id: 'mode-switch',
      title: 'A → B',
      points,
      transportMode: 'foot',
      isVisible: true,
    }])
    const pending = state.setRouteTransportMode('mode-switch', 'car')
    expect(state.routes.value[0].transportMode).toBe('car')
    await pending
    expect(urls[0]).toContain('routed-foot')
    expect(urls[1]).toContain('routed-car')
    const saved = JSON.parse(JSON.stringify(state.routes.value))
    const reloaded = useGeolocationRoutes(ref(undefined))
    await reloaded.setInitialRoutes(saved)
    expect(reloaded.routes.value[0].transportMode).toBe('car')
    expect(reloaded.routes.value[0].duration).toBe(600)
  })

  it('connects cable stations locally and preserves an imported track on reload', async () => {
    const request = mock(async () => response(999))
    globalThis.fetch = Object.assign(request, { preconnect: originalFetch.preconnect })
    const state = useGeolocationRoutes(ref(undefined))
    await state.setInitialRoutes([{
      id: 'a',
      title: 'Lift',
      transportMode: 'cable',
      points,
      isVisible: true,
    }])
    const first = state.routes.value[0]!
    expect(first.geometry).toEqual(points.map(p => p.coordinates))
    expect([first.isDirect, first.distance, first.duration]).toEqual([true, 0, 0])
    await state.setInitialRoutes([{ ...state.routes.value[0]!, isDirect: false, geometry: [points[0]!.coordinates, [121.54, 25.11], points[1]!.coordinates] }])
    expect(state.routes.value[0]!.geometry).toHaveLength(3)
    expect(state.routes.value[0]!.isDirect).toBe(false)
    expect(request).not.toHaveBeenCalled()
  })

  it('does not calculate transit with a cycling or walking provider', async () => {
    const fetchMock = mock(async () => response(999))
    globalThis.fetch = Object.assign(fetchMock, { preconnect: originalFetch.preconnect })
    const route = await routingService.calculateRoute(points, 'transit', 'bus')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(route).toMatchObject({ distance: 0, duration: 0, isDirect: true })
  })

  it('ignores an older response after a rapid car → bike change', async () => {
    const pending: Array<(value: Response) => void> = []
    const fetchReplacement = mock(() => new Promise<Response>(resolve => pending.push(resolve)))
    globalThis.fetch = Object.assign(fetchReplacement, { preconnect: originalFetch.preconnect })
    const state = useGeolocationRoutes(ref(undefined))
    state.routes.value = [{
      id: 'race',
      title: 'A → B',
      points: points.map(p => ({ ...p, coordinates: [p.coordinates[0] + 0.01, p.coordinates[1]] as [number, number] })),
      transportMode: 'foot',
      isVisible: true,
    }]
    const car = state.setRouteTransportMode('race', 'car')
    const bike = state.setRouteTransportMode('race', 'bike')
    pending[1](response(200))
    await bike
    pending[0](response(900))
    await car
    expect(state.routes.value[0]).toMatchObject({ transportMode: 'bike', duration: 200, isFetching: false })
  })
})
