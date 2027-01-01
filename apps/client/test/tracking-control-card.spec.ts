import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import TrackingControlCard from '../src/components/05.modules/activity-tracking/ui/tracking-control-card.vue'
import { useTrackingStore } from '../src/shared/store/tracking.store'

const env = vi.hoisted(() => ({ isMobileApp: true }))
const error = vi.fn()
vi.mock('~/shared/lib/env', () => env)
vi.mock('~/shared/lib/connectivity', () => ({ useConnectivity: () => ({ isOnline: ref(true), forcedOffline: ref(false) }) }))
vi.mock('~/shared/composables/use-toast', () => ({ useToast: () => ({ error }) }))
vi.mock('~/shared/services/tracking/geotrack-client', () => ({ geotrack: {} }))
vi.mock('~/shared/services/tracking/track-sync', () => ({ runSync: vi.fn() }))
vi.mock('~/shared/store/auth.store', () => ({ useAuthStore: vi.fn() }))
vi.mock('~/components/01.kit/kit-btn', () => ({ KitBtn: { template: '<button><slot /></button>' } }))
vi.mock('@iconify/vue', () => ({ Icon: { render: () => null } }))

beforeEach(() => {
  setActivePinia(createPinia())
  env.isMobileApp = true
  error.mockClear()
})

it('shows a single hint while waiting, valid zero speed on a fix and no expired readings', async () => {
  const store = useTrackingStore()
  store.isRunning = true
  const card = mount(TrackingControlCard)
  const gps = card.get('details')
  expect(gps.text()).toContain('Ждём первую точку')
  expect(gps.find('dl').exists()).toBe(false)

  store.lastFixTsUtc = store.lastSavedTsUtc = store.statusCheckedAt
  store.telemetry = { ...store.telemetry, activity: 'still', speedKmh: 0, accuracyM: 7 }
  await nextTick()
  expect(gps.findAll('dd').map(el => el.text())).toEqual(['Покой', '0 км/ч', '±7 м'])

  store.statusCheckedAt += 60_000
  await nextTick()
  expect(gps.text()).toContain('Ждём обновления координат')
  expect(gps.find('dl').exists()).toBe(false)
  card.unmount()
})

it('shows the saved recording mode, keeps it on failure and reports phone battery separately', async () => {
  const store = useTrackingStore()
  const setMode = vi.spyOn(store, 'setRecordingMode').mockImplementation(async (mode) => {
    store.recordingMode = mode
  })
  const card = mount(TrackingControlCard)
  const control = card.get('[role="switch"]')
  expect(control.attributes('aria-checked')).toBe('false')
  expect(card.text()).toContain('раз в 3 с')
  expect(card.text()).not.toContain('мА·ч')

  await control.trigger('click')
  await flushPromises()
  expect(setMode).toHaveBeenCalledWith('economy')
  expect(control.attributes('aria-checked')).toBe('true')
  expect(card.text()).toContain('После 2 мин покоя')
  expect(card.text()).toContain('раз в 30 с')
  store.batteryUsedMah = 12.3
  setMode.mockRejectedValueOnce(new Error('Ошибка записи'))
  await control.trigger('click')
  await flushPromises()
  expect(setMode).toHaveBeenLastCalledWith('standard')
  expect(error).toHaveBeenCalledWith('Ошибка записи')
  expect(control.attributes('aria-checked')).toBe('true')
  expect(control.attributes('disabled')).toBeUndefined()
  expect(card.text()).toContain('12,3 мА·ч')
  card.unmount()
})

it('keeps Android settings off the web and hides GPS details until recording starts', async () => {
  env.isMobileApp = false
  const store = useTrackingStore()
  const card = mount(TrackingControlCard)
  expect(card.find('details').exists()).toBe(false)
  store.isRunning = true
  await nextTick()
  expect(card.findAll('summary').map(el => el.text())).toEqual(['Данные GPS'])
  card.unmount()
})
