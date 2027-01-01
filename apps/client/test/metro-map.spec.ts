import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { computed, reactive, ref, watch } from 'vue'
import MetroMap from '../src/components/03.domain/metro/ui/metro-map.vue'
import GeolocationMap from '../src/components/03.domain/trip-info/geolocation-section/ui/geolocation-map.vue'
import CitiesListDialog from '../src/components/04.features/trip-info/trip-overview/ui/dialogs/cities-list-dialog.vue'

const {
  fit,
  zoom,
  fly,
  settings,
  init,
  interactive,
  draggable,
  setStyle,
} = vi.hoisted(() => ({
  fit: vi.fn(),
  init: vi.fn(),
  interactive: vi.fn(),
  draggable: vi.fn(),
  setStyle: vi.fn(),
  zoom: vi.fn(),
  fly: vi.fn(),
  settings: { activeTileSource: 'osm' },
}))

vi.mock('~/components/01.kit/kit-map', async () => ({
  useKitMap: (await import('~/components/01.kit/kit-map/composables/use-kit-map')).useKitMap,
  KitMap: (await import('~/components/01.kit/kit-map/ui/kit-map.vue')).default,
}))
vi.mock('~/components/01.kit/kit-map/composables/use-kit-map', () => ({
  useKitMap: () => ({
    mapInstance: ref({
      on: vi.fn(),
      resize: vi.fn(),
      zoomTo: zoom,
      getZoom: () => 10,
      flyTo: fly,
    }),
    isMapReady: ref(true),
    initMap: init,
    setInteractive: interactive,
    updateMarkers: vi.fn(),
    updateRoutes: vi.fn(),
    fitViewToMarkers: fit,
    setStyle,
  }),
}))
vi.mock('~/components/01.kit/kit-map/ui/kit-map-search-control.vue', () => ({ default: {} }))
vi.mock('~/components/01.kit/kit-map/ui/kit-map-layer-menu.vue', () => ({ default: { template: '<div @click="$emit(\'select\', \'custom\')"><slot /></div>' } }))
vi.mock('~/components/01.kit/kit-dropdown', () => ({ KitDropdown: { template: '<div><slot name="trigger" /></div>' } }))
vi.mock('~/components/01.kit/kit-dialog-with-close', () => ({ KitDialogWithClose: { props: ['visible'], template: '<div v-if="visible"><slot /></div>' } }))
vi.mock('~/shared/services/geo', () => ({ computeBoundingBox: () => null, isValidCoordinate: () => true }))
vi.mock('~/components/03.domain/trip-info/geolocation-section/composables/use-geolocation-map', () => ({
  useGeolocationMap: (controller: object) => ({
    ...controller,
    attachOverlays: vi.fn(),
    isMapLoaded: ref(true),
    modifyInteraction: { setActive: draggable },
    setActivePointId: vi.fn(),
    setSelectionMarker: vi.fn(),
    fitToContent: fit,
  }),
}))
vi.mock('~/shared/lib/map-providers', () => ({ mapProviders: [] }))
vi.mock('~/shared/lib/opener', () => ({ openExternalUrl: vi.fn() }))
vi.mock('~/shared/lib/map-styles-sources', () => ({ TILE_SOURCES_META: { osm: {}, custom: {} }, getMapStyle: (id: string) => id, getEffectiveMapTilerKey: () => '' }))
vi.mock('~/shared/store/app-settings.store', () => ({ useAppSettingsStore: () => reactive(settings) }))
vi.mock('~/shared/composables/use-toast', () => ({ useToast: vi.fn() }))
vi.mock('maplibre-gl', () => ({
  Marker: class {
    setLngLat() { return this }
    addTo() { return this }
    remove() {}
  },
}))
vi.mock('~/components/01.kit/kit-btn', () => ({ KitBtn: { template: '<button />' } }))
vi.mock('~/components/01.kit/kit-view-switcher', () => ({ KitViewSwitcher: { template: '<div />' } }))
vi.mock('@iconify/vue', () => ({ Icon: { template: '<i />' } }))

const system = {
  id: 'metro',
  city: 'City',
  lines: [{
    id: 'line',
    name: 'Line',
    lineNumber: '1',
    color: '#123456',
    stations: [
      { id: 'a', name: 'A', latitude: 1, longitude: 2 },
      { id: 'b', name: 'B', latitude: 2, longitude: 3 },
    ],
  }],
}

function mountMap(inline: boolean) {
  vi.stubGlobal('computed', computed)
  vi.stubGlobal('ref', ref)
  vi.stubGlobal('watch', watch)

  return mount(MetroMap, { props: { inline, system, rides: [], active: true } })
}

afterEach(() => {
  settings.activeTileSource = 'osm'
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('keeps the inline map inert until clicked and resets for another city', async () => {
  const wrapper = mountMap(true)
  const overlay = wrapper.get('.map-activation')
  expect(overlay.text()).toBe('Нажмите, чтобы активировать карту')
  await overlay.trigger('wheel')
  await overlay.trigger('touchmove')
  expect(wrapper.get('.map-content').attributes()).toHaveProperty('inert')
  await overlay.trigger('click')
  expect(wrapper.find('.map-activation').exists()).toBe(false)
  expect(wrapper.get('.map-content').attributes()).not.toHaveProperty('inert')
  await wrapper.setProps({ system: { ...system, id: 'other' } })
  expect(wrapper.find('.map-activation').exists()).toBe(true)
  wrapper.unmount()
})

it('allows immediate interaction outside the trip plan', () => {
  const wrapper = mountMap(false)
  expect(wrapper.find('.kit-map-controls').exists()).toBe(true)
  expect(wrapper.find('.map-activation').exists()).toBe(false)
  expect(wrapper.get('.map-content').attributes()).not.toHaveProperty('inert')
  wrapper.unmount()
})

it('uses the day map height and geolocation controls for inline metro routes', async () => {
  vi.stubGlobal('navigator', {
    geolocation: {
      getCurrentPosition: (success: PositionCallback) => success({ coords: { longitude: 2, latitude: 3 } } as GeolocationPosition),
    },
  })
  const wrapper = mountMap(true)
  await flushPromises()
  expect(wrapper.get('.kit-map-wrapper').attributes('style')).toContain('450px')
  await wrapper.get('.map-activation').trigger('click')
  const click = (label: string) => wrapper.get(`[aria-label="${label}"]`).trigger('click')
  fit.mockClear()
  await click('Вписать весь маршрут')
  expect(fit).toHaveBeenCalledOnce()
  await click('Приблизить')
  expect(zoom).toHaveBeenCalledWith(11, { duration: 250 })
  await click('Мое местоположение')
  expect(fly).toHaveBeenCalledWith(expect.objectContaining({ center: [2, 3] }))
  await click('Слои карты')
  expect(settings.activeTileSource).toBe('custom')
  expect(setStyle).toHaveBeenCalledWith('custom', { diff: false })
  await click('Во весь экран')
  expect(wrapper.get('.kit-map-wrapper').classes()).toContain('is-fullscreen')
  wrapper.unmount()
})

it('lists cities in trip order without repeating a matching country name', async () => {
  const wrapper = mount(CitiesListDialog, { props: { visible: true } })
  expect(wrapper.text()).toContain('Города пока не добавлены')

  const place = {
    kind: 'settlement' as const,
    countryId: null,
    regionName: null,
    timezone: null,
    retired: false,
  }
  await wrapper.setProps({
    cityRefs: [
      {
        ...place,
        id: 'sg',
        name: 'Сингапур',
        countryName: 'Сингапур',
        countryCode: 'SG',
        latitude: 1.35,
        longitude: 103.82,
        position: 7,
      },
      {
        ...place,
        id: 'cn',
        name: 'Чэнду',
        countryName: 'Китай',
        countryCode: 'CN',
        latitude: 30.57,
        longitude: 104.06,
        position: 2,
      },
    ],
  })

  const cities = wrapper.findAll('ol button')
  expect(cities.map(city => city.get('.city-number').text())).toEqual(['1', '2'])
  expect(cities.map(city => city.get('.city-name').text())).toEqual(['Чэнду', 'Сингапур'])
  expect(cities[0].get('.city-country').text()).toBe('Китай')
  expect(cities[1].find('.city-country').exists()).toBe(false)
  expect(cities[1].attributes('aria-label')).toBe('Сингапур — показать на карте')
  wrapper.unmount()
})

it('opens a city with the shared toolbar, immediate interaction and external maps', async () => {
  const wrapper = mount(CitiesListDialog, {
    props: {
      visible: true,
      cityRefs: [{
        id: 'taipei',
        name: 'Тайбэй',
        countryName: 'Тайвань',
        countryCode: 'TW',
        countryId: null,
        regionName: null,
        latitude: 25.04,
        longitude: 121.5,
        kind: 'settlement',
        position: 0,
        timezone: null,
        retired: false,
      }],
    },
  })
  expect(init).not.toHaveBeenCalled()
  await wrapper.get('.city-item-btn').trigger('click')
  await flushPromises()
  expect(init).toHaveBeenCalledExactlyOnceWith(expect.anything(), null, expect.objectContaining({ center: [121.5, 25.04], interactive: true }))
  expect(wrapper.findAll('.kit-map-controls')).toHaveLength(1)
  expect(wrapper.find('.map-activation').exists()).toBe(false)
  expect(wrapper.find('[aria-label="Открыть метку в другой карте"]').exists()).toBe(true)
  expect(wrapper.find('[aria-label="Показать метку"]').exists()).toBe(true)
  wrapper.unmount()
})

it('shares a single map with the route editor and respects readonly and parent fullscreen', async () => {
  const wrapper = mount(GeolocationMap, {
    props: {
      center: [1, 2],
      points: [{ id: 'a', type: 'poi', coordinates: [3, 4] }],
      routes: [],
      interactiveOnClick: true,
      height: '450px',
      mode: 'pan',
      isLoading: false,
      isFullscreen: false,
      readonly: false,
    },
  })
  await flushPromises()
  expect(init).toHaveBeenCalledExactlyOnceWith(expect.anything(), null, expect.objectContaining({ center: [3, 4], interactive: false }))
  expect(wrapper.emitted('mapReady')).toHaveLength(1)
  expect(draggable).toHaveBeenLastCalledWith(false)
  await wrapper.get('.map-activation').trigger('click')
  expect(interactive).toHaveBeenLastCalledWith(true)
  expect(draggable).toHaveBeenLastCalledWith(true)
  await wrapper.setProps({ readonly: true })
  expect(draggable).toHaveBeenLastCalledWith(false)
  await wrapper.get('[aria-label="Вписать весь маршрут"]').trigger('click')
  expect(fit).toHaveBeenCalledOnce()
  await wrapper.get('[aria-label="Во весь экран"]').trigger('click')
  expect(wrapper.emitted('toggleFullscreen')).toHaveLength(1)
  await wrapper.setProps({ isFullscreen: true })
  await wrapper.get('[aria-label="Показать/скрыть панель"]').trigger('click')
  expect(wrapper.emitted('togglePanel')).toHaveLength(1)
  expect(init).toHaveBeenCalledOnce()
  wrapper.unmount()
})

it('mounts the shared controls only inside the supplied toolbar and cleans up on unmount', async () => {
  const { default: KitMap } = await import('../src/components/01.kit/kit-map/ui/kit-map.vue')
  const target = document.createElement('div')
  const wrapper = mount(KitMap, { props: { center: [1, 2], controlsTarget: null, fitContent: fit } })
  await flushPromises()
  expect(wrapper.find('.kit-map-controls').exists()).toBe(false)
  await wrapper.setProps({ controlsTarget: target })
  expect(target.querySelectorAll('.kit-map-controls.is-horizontal')).toHaveLength(1)
  expect(wrapper.find('.kit-map-controls').exists()).toBe(false)
  target.querySelector<HTMLButtonElement>('[aria-label="Приблизить"]')!.click()
  expect(zoom).toHaveBeenCalledOnce()
  await wrapper.setProps({ controlsTarget: null })
  expect(target.querySelector('.kit-map-controls')).toBeNull()
  await wrapper.setProps({ controlsTarget: target })
  expect(init).toHaveBeenCalledOnce()
  wrapper.unmount()
  expect(target.querySelector('.kit-map-controls')).toBeNull()
})
