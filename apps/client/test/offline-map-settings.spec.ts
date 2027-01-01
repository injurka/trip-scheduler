import type { OfflineMapOptions } from '../src/shared/lib/offline-map-options'
import type { TripWithDays } from '../src/shared/types/models/trip'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OfflineDownloadDialog from '../src/components/02.shared/offline-manager/ui/offline-download-dialog.vue'
import OfflineMapSettings from '../src/components/02.shared/offline-manager/ui/offline-map-settings.vue'
import { getOfflineMapAreas, mapAreaRevision } from '../src/shared/lib/offline-map-options'

vi.mock('@iconify/vue', () => ({ Icon: { template: '<i />' } }))
vi.mock('../src/shared/lib/map-styles-sources', () => ({ getEffectiveMapTilerKey: () => '', getCustomTileUrl: () => '', getMapStyle: () => '' }))
const trip = {
  sections: [],
  days: ['day-1', 'day-2'].map(id => ({ id, title: id, activities: [{ sections: [{ type: 'geolocation', points: [{ coordinates: [121, 25] }] }] }] })),
} as unknown as TripWithDays
const wrappers: ReturnType<typeof mount>[] = []
function render() {
  let applyUpdate: (value: OfflineMapOptions) => void = () => {}
  const wrapper = mount(OfflineMapSettings, {
    props: {
      'onUpdate:modelValue': (value: OfflineMapOptions) => applyUpdate(value),
      trip,
      'modelValue': { maxZoom: 15, style: 'osm' },
      'coverage': [{
        areaId: 'day-1',
        revision: mapAreaRevision(getOfflineMapAreas(trip)[0], 'osm'),
        title: 'day-1',
        style: 'osm',
        maxZoom: 15,
        terrain: false,
        savedAt: 1,
      }],
    },
    global: {
      stubs: {
        KitBtn: { template: '<button><slot /></button>' },
        KitCheckbox: { props: ['modelValue'], emits: ['update:modelValue'], template: '<button role="checkbox" :aria-checked="modelValue" @click="$emit(\'update:modelValue\', !modelValue)"><slot /></button>' },
        KitSelectWithSearch: { props: ['modelValue', 'items', 'label'], emits: ['update:modelValue'], template: '<label>{{ label }}<select :value="modelValue" @change="$emit(\'update:modelValue\', Number($event.target.value) || $event.target.value)"><option v-for="item in items" :key="item.value" :value="item.value">{{ item.label }}</option></select></label>' },
      },
    },
  })
  applyUpdate = (value) => {
    void wrapper.setProps({ modelValue: value })
  }
  wrappers.push(wrapper)

  return wrapper
}
afterEach(() => {
  wrappers.forEach(wrapper => wrapper.unmount())
  wrappers.length = 0
})

describe('offline map selection', () => {
  it('shows saved areas and lets users choose individual days in the same trip', async () => {
    const wrapper = render()
    expect(wrapper.text()).toContain('Сохранено')
    expect(wrapper.text()).toContain('Области: 2 из 2')
    await wrapper.findAll('[role="checkbox"]')[0].trigger('click')
    await flushPromises()
    expect(wrapper.props('modelValue').areaIds).toEqual(['day-2'])
    expect(wrapper.text()).toContain('Области: 1 из 2')
  })
  it('drops the saved badge after a point moves but not after a rename', async () => {
    const wrapper = render()
    const copy = JSON.parse(JSON.stringify(trip))
    copy.days[0].title = 'Renamed'
    await wrapper.setProps({ trip: copy })
    expect(wrapper.text()).toContain('Сохранено')
    const moved = JSON.parse(JSON.stringify(copy))
    moved.days[0].activities[0].sections[0].points[0].coordinates = [2.35, 48.85]
    await wrapper.setProps({ trip: moved })
    expect(wrapper.text()).not.toContain('Сохранено')
  })
  it('updates the estimate when detail changes and allows selecting no areas without losing the trip', async () => {
    const wrapper = render()
    const original = wrapper.find('.map-estimate').text()
    await wrapper.findAll('select')[0].setValue('10')
    await flushPromises()
    expect(wrapper.props('modelValue').maxZoom).toBe(10)
    expect(wrapper.find('.map-estimate').text()).not.toBe(original)
    await wrapper.findAll('button').find(button => button.text() === 'Снять')!.trigger('click')
    await flushPromises()
    expect(wrapper.props('modelValue').areaIds).toEqual([])
    expect(wrapper.text()).toContain('Выберите хотя бы одну область')
  })
})

describe('offline download options', () => {
  it('allows saving the plan alone and remembers the selection when updating', async () => {
    const wrapper = mount(OfflineDownloadDialog, {
      props: { visible: true, trip },
      global: {
        stubs: {
          KitDialogWithClose: { template: '<div><slot /></div>' },
          KitBtn: { template: '<button><slot /></button>' },
          OfflineMapSettings: true,
        },
      },
    })
    wrappers.push(wrapper)
    await wrapper.findAll('button').find(button => button.text() === 'Только план')!.trigger('click')
    const save = wrapper.findAll('button').find(button => button.text() === 'Сохранить план')!
    expect(save.attributes('disabled')).toBeUndefined()
    await save.trigger('click')
    const extras = { includeMedia: false, includeDocuments: false, includeNotes: false, includeMapTiles: false }
    expect(wrapper.emitted('confirm')?.[0][0]).toMatchObject(extras)
    await wrapper.setProps({ visible: false })
    await wrapper.findAll('button').find(button => button.text() === 'Выбрать все')!.trigger('click')
    await wrapper.setProps({ visible: true, initialExtras: extras })
    expect(wrapper.findAll('[aria-checked="true"]')).toHaveLength(0)
    expect(wrapper.text()).toContain('Сохранить план')
  })
})
