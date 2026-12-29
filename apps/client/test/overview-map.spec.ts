import type { Coordinate, MapRoute } from '../src/components/03.domain/trip-info/geolocation-section/models/types'
import Polyline from '@mapbox/polyline'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { getRoutingInput } from '../src/components/03.domain/trip-info/lib/road-routes'
import MapWidget from '../src/components/04.features/trip-info/trip-overview/ui/content/map-widget.vue'
import { setForcedOffline } from '../src/shared/lib/connectivity'

enableAutoUnmount(afterEach)

const api = vi.hoisted(() => ({
  local: vi.fn(),
  save: vi.fn(),
  read: vi.fn(),
  write: vi.fn(),
  calculate: vi.fn(),
}))
vi.mock('~/shared/services/geo/road-geometry-cache', () => ({ readRoadGeometries: api.local, saveRoadGeometry: api.save }))
vi.mock('~/shared/services/geo/routing.service', async importOriginal => ({
  ...await importOriginal<typeof import('../src/shared/services/geo/routing.service')>(),
  routingService: { calculateRoute: api.calculate },
}))
vi.mock('~/shared/store/auth.store', () => ({ useAuthStore: () => ({ isAuthenticated: true }) }))
vi.mock('~/shared/services/trpc/trpc.service', () => ({
  trpc: {
    geo: {
      readRoadCache: { mutate: api.read },
      writeRoadCache: { mutate: api.write },
    },
  },
}))
vi.mock('vue-router', () => ({ useRouter: () => ({}) }))
vi.mock('@iconify/vue', () => ({ Icon: { template: '<i />' } }))
vi.mock('~/components/01.kit/kit-btn', () => ({ KitBtn: { template: '<button />' } }))
vi.mock('~/components/03.domain/trip-info/geolocation-section/ui/geolocation-map.vue', () => ({
  default: { name: 'GeolocationMap', props: ['routes'], template: '<div />' },
}))

const tripId = crypto.randomUUID()
const drive: MapRoute = {
  id: 'drive',
  title: 'Мурманск — Териберка',
  isVisible: true,
  isDirect: true,
  transportMode: 'car',
  points: [
    { id: 'a', type: 'start', coordinates: [33.08, 68.97] },
    { id: 'b', type: 'end', coordinates: [35.13, 69.18] },
  ],
}
const geometry: Coordinate[] = [[33.08, 68.97], [34.5, 68.8], [35.13, 69.18]]
const record = { geometry, distance: 130000, duration: 7200, savedAt: Date.now() }
const encoded = Polyline.encode(geometry.map(([x, y]) => [y, x]))

let reveal: () => void

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      reveal = () => callback([{ isIntersecting: true }])
    }

    observe() {}
    disconnect() {}
  })
  vi.stubGlobal('useDisplay', () => ({ smAndDown: false }))

  api.local.mockResolvedValue(new Map())
  api.read.mockResolvedValue([])
})

afterEach(() => {
  setForcedOffline(false)
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  localStorage.clear()
})

it('shows cached roads, reads only missing keys from the trip and never computes or uploads routes', async () => {
  const bike: MapRoute = { ...drive, id: 'bike', transportMode: 'bike' }
  const walk: MapRoute = { ...drive, id: 'walk', transportMode: 'foot' }
  api.local.mockResolvedValue(new Map([[getRoutingInput(bike)!.key, record]]))
  api.read.mockImplementation(async ({ keys }) => [{
    ...record,
    key: keys[0],
    geometry: encoded,
  }])
  const routes = [drive, bike, walk, { ...drive, id: 'repeat' }]
  const wrapper = mount(MapWidget, { props: { tripId, routes } })

  await nextTick()
  expect(api.local).not.toHaveBeenCalled()
  expect(wrapper.findComponent({ name: 'GeolocationMap' }).exists()).toBe(false)
  reveal()
  await vi.waitFor(() => expect(api.save).toHaveBeenCalledOnce())
  expect(api.read).toHaveBeenCalledOnce()
  expect(api.read.mock.calls[0]![0]).toMatchObject({ tripId, keys: [expect.any(String), expect.any(String)] })
  const displayed = wrapper.getComponent({ name: 'GeolocationMap' }).props('routes') as MapRoute[]
  expect(displayed.map(r => r.geometry)).toEqual([geometry, geometry, undefined, geometry])
  expect(displayed.map(r => r.isDirect)).toEqual([false, false, true, false])
  expect(drive.isDirect).toBe(true)
  expect(api.calculate).not.toHaveBeenCalled()
  expect(api.write).not.toHaveBeenCalled()
})

it('respects the shared road preference and leaves original routes intact when disabled', async () => {
  localStorage.setItem('trip-map:road-routes', 'false')
  const wrapper = mount(MapWidget, { props: { tripId, routes: [drive] } })
  await nextTick()
  reveal()
  await flushPromises()
  expect(wrapper.getComponent({ name: 'GeolocationMap' }).props('routes')).toEqual([drive])
  expect(api.local).not.toHaveBeenCalled()
  expect(api.read).not.toHaveBeenCalled()
  expect(api.calculate).not.toHaveBeenCalled()
})

it('keeps saved tracks and skips hidden paths when all visible roads are cached locally', async () => {
  const hidden = { ...drive, id: 'hidden', transportMode: 'bike' as const, isVisible: false }
  const track = {
    ...drive,
    id: 'saved',
    transportMode: 'foot' as const,
    geometry,
    isDirect: false,
  }
  const key = getRoutingInput(drive)!.key
  api.local.mockResolvedValue(new Map([[key, record]]))
  const wrapper = mount(MapWidget, { props: { tripId, routes: [drive, hidden, track] } })
  await nextTick()
  reveal()
  await flushPromises()
  expect(api.local).toHaveBeenCalledExactlyOnceWith([key])
  expect(wrapper.getComponent({ name: 'GeolocationMap' }).props('routes')).toEqual([
    expect.objectContaining({ id: drive.id, geometry, isDirect: false }),
    track,
  ])
  expect(api.read).not.toHaveBeenCalled()
  expect(api.write).not.toHaveBeenCalled()
  expect(api.calculate).not.toHaveBeenCalled()
})

it('stays schematic offline and cancels an outstanding server read on navigation', async () => {
  setForcedOffline(true)
  let finish!: (rows: unknown[]) => void
  api.read.mockReturnValue(new Promise((resolve) => {
    finish = resolve
  }))
  const wrapper = mount(MapWidget, { props: { tripId, routes: [drive] } })
  await nextTick()
  reveal()
  await flushPromises()
  expect(api.local).toHaveBeenCalledOnce()
  expect(api.read).not.toHaveBeenCalled()
  expect(wrapper.getComponent({ name: 'GeolocationMap' }).props('routes')).toEqual([drive])
  setForcedOffline(false)
  await vi.waitFor(() => expect(api.read).toHaveBeenCalledOnce())
  const [request, { signal }] = api.read.mock.calls[0]!
  wrapper.unmount()
  expect(signal.aborted).toBe(true)
  finish([{ ...record, key: request.keys[0], geometry: encoded }])
  await flushPromises()
  expect(api.save).not.toHaveBeenCalled()
  expect(api.calculate).not.toHaveBeenCalled()
})

it.each([false, true])('fits a delayed road unless the user has interacted (%s)', async (interacted) => {
  let finish!: (rows: unknown[]) => void
  api.read.mockReturnValue(new Promise((resolve) => {
    finish = resolve
  }))
  const wrapper = mount(MapWidget, { props: { tripId, routes: [drive] } })
  await nextTick()
  reveal()
  await vi.waitFor(() => expect(api.read).toHaveBeenCalledOnce())
  const map = wrapper.getComponent({ name: 'GeolocationMap' })
  const fitToContent = vi.fn()
  map.vm.$emit('mapReady', { fitToContent })
  expect(fitToContent).toHaveBeenCalledOnce()

  if (interacted)
    await map.trigger('pointerdown')

  finish([{ ...record, key: api.read.mock.calls[0]![0].keys[0], geometry: encoded }])
  await flushPromises()
  expect(map.props('routes')).toEqual([expect.objectContaining({ geometry })])
  expect(fitToContent).toHaveBeenCalledTimes(interacted ? 1 : 2)
})
