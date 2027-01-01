import type { DaySummary } from '../src/components/03.domain/activity-day-summary/types'
import type { TrackingStatus } from '../src/shared/services/tracking/tracking-types'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { formatActivityDistance, formatActivityDuration, formatActivityTime } from '../src/components/03.domain/activity-day-summary/format'
import ActivityTrackingDays from '../src/components/05.modules/activity-tracking/ui/activity-tracking-days.vue'
import CompletedRecording from '../src/components/05.modules/activity-tracking/ui/completed-recording.vue'
import { useTrackingStore } from '../src/shared/store/tracking.store'

const api = vi.hoisted(() => ({
  getDaySummary: vi.fn(),
  analyzeQualityIssue: vi.fn(),
  localPoints: vi.fn(),
  calculate: vi.fn(),
  status: vi.fn(),
  stop: vi.fn(),
  sync: vi.fn(),
}))
const online = ref(true)
vi.mock('@iconify/vue', () => ({ Icon: { render: () => null } }))
vi.mock('~/shared/lib/connectivity', () => ({ useConnectivity: () => ({ isOnline: online }) }))
vi.mock('~/shared/services/database/tracking.service', () => ({ trackingService: api }))
vi.mock('~/shared/services/tracking/geotrack-client', () => ({ geotrack: { ...api, isAvailable: async () => true } }))
vi.mock('~/shared/services/tracking/track-sync', () => ({ runSync: api.sync }))
vi.mock('~/shared/store/auth.store', () => ({ useAuthStore: () => ({ isAuthenticated: true }) }))
vi.mock('../src/components/05.modules/activity-tracking/lib/review-pending', () => ({ reviewPending: api.calculate }))

const status: TrackingStatus = {
  ownerId: 'alice',
  running: false,
  unsentCount: 0,
  network: 'wifi',
  batteryIgnored: true,
  lastFixTsUtc: Date.parse('2026-11-16T16:01:00Z'),
}
const summary: DaySummary = {
  dayUtc: '2026-11-17',
  totalDistanceM: 1234,
  totalDurationMs: 0,
  firstPointTs: 1,
  lastPointTs: status.lastFixTsUtc,
  byActivity: [],
  hasData: true,
  review: { count: 1, metroTrips: 1, metroDurationMs: 480_000, pauses: 0 },
}
function setup() {
  const wrapper = mount(CompletedRecording, {
    props: { timeZone: 'Asia/Taipei' },
    global: { stubs: { KitBtn: { template: '<button><slot /></button>' } } },
  })

  return { wrapper, store: useTrackingStore() }
}
beforeEach(() => {
  vi.resetAllMocks()
  online.value = true
  setActivePinia(createPinia())
  localStorage.setItem('auth_user', JSON.stringify({ id: 'alice' }))
  api.getDaySummary.mockResolvedValue({ summary, timeZone: 'Asia/Taipei' })
  api.localPoints.mockResolvedValue([])
  api.stop.mockResolvedValue(status)
  api.status.mockResolvedValue(status)
  api.sync.mockResolvedValue(0)
})

it('checks the date of the last fix once on actual stop and exposes the focused review without automatic AI or writes', async () => {
  const { store, wrapper } = setup()

  try {
    store.applyStatus(status)
    await flushPromises()
    expect(wrapper.text()).toBe('')
    store.applyStatus({ ...status, running: true })
    await store.toggle(false)
    await flushPromises()
    expect(api.sync).toHaveBeenCalledOnce()
    expect(api.getDaySummary).toHaveBeenCalledWith('2026-11-17', 'Asia/Taipei', expect.any(AbortSignal))
    expect(wrapper.text()).toContain('1.2 км')
    expect(wrapper.text()).toContain('1 спорный участок')
    expect(wrapper.text()).toContain('8 мин без GPS')
    await wrapper.findAll('button').at(-1)!.trigger('click')
    expect(wrapper.emitted('review')).toEqual([['2026-11-17']])

    for (let i = 0; i < 10; i++) {
      store.applyStatus(status)
      await nextTick()
    }

    expect(api.getDaySummary).toHaveBeenCalledOnce()
    expect(api.analyzeQualityIssue).not.toHaveBeenCalled()
    await wrapper.get('button').trigger('click')
    expect(wrapper.text()).toBe('')
    window.dispatchEvent(new Event('tracking-summaries-changed'))
    await flushPromises()
    expect(api.getDaySummary).toHaveBeenCalledOnce()
  }
  finally { wrapper.unmount() }
})

it('keeps local-only results separate, rechecks after the queue drains and refreshes when the user fixes a finding', async () => {
  online.value = false
  const { store, wrapper } = setup()

  try {
    const points = [{ tsUtc: status.lastFixTsUtc, localPending: true }]
    api.localPoints.mockResolvedValue(points)
    api.calculate.mockResolvedValue({ ...summary, gapDurationMs: 60_000 })
    store.applyStatus({ ...status, running: true })
    store.applyStatus({ ...status, unsentCount: 1 })
    await flushPromises()
    expect(api.localPoints).toHaveBeenCalledWith(Date.parse('2026-11-16T16:00:00Z'), Date.parse('2026-11-17T16:00:00Z'))
    expect(api.calculate).toHaveBeenCalledWith({ day: '2026-11-17', points }, expect.any(AbortSignal))
    expect(wrapper.text()).toContain('после синхронизации')
    expect(wrapper.text()).toContain('Паузы · 1 мин')
    expect(wrapper.text()).not.toContain('метро')
    expect(api.getDaySummary).not.toHaveBeenCalled()
    store.applyStatus(status)
    online.value = true
    await flushPromises()
    expect(wrapper.text()).toContain('Проверить маршрут')
    api.getDaySummary.mockResolvedValue({ summary: { ...summary, review: { count: 0, pauses: 0, metroDurationMs: 0, metroTrips: 0 } } })
    window.dispatchEvent(new Event('tracking-summaries-changed'))
    await flushPromises()
    expect(wrapper.text()).toContain('Спорных участков не найдено')
    await wrapper.findAll('button').at(-1)!.trigger('click')
    expect(wrapper.emitted('openMap')).toEqual([['2026-11-17']])
  }
  finally { wrapper.unmount() }
})

it.each(['account', 'storage', 'start', 'unmount'])('cancels stale responses on %s', async (reason) => {
  const { store, wrapper } = setup()
  const stale = Promise.withResolvers<{ summary: DaySummary }>()
  api.getDaySummary.mockReturnValueOnce(stale.promise)
  store.applyStatus({ ...status, running: true })
  store.applyStatus(status)
  await nextTick()
  const signal = api.getDaySummary.mock.calls[0][2]

  if (reason === 'account' || reason === 'storage') {
    localStorage.setItem('auth_user', JSON.stringify({ id: 'bob' }))
    window.dispatchEvent(reason === 'storage' ? new StorageEvent('storage', { key: 'auth_user' }) : new Event('tracking-owner-changed'))
  }
  else if (reason === 'start') {
    store.applyStatus({ ...status, running: true })
  }
  else {
    wrapper.unmount()
  }

  stale.resolve({ summary })
  await flushPromises()
  expect(signal.aborted).toBe(true)

  if (reason !== 'unmount') {
    expect(wrapper.text()).toBe('')
    wrapper.unmount()
  }
})

it('distinguishes missing GPS, storage failure, offline and retryable API failure from a clean day', async () => {
  const { store, wrapper } = setup()

  try {
    store.applyStatus({ ...status, running: true, lastFixTsUtc: null })
    store.applyStatus({ ...status, lastFixTsUtc: null })
    await nextTick()
    expect(wrapper.text()).toContain('не получено GPS-точек')
    store.applyStatus({ ...status, running: true })
    store.applyStatus({ ...status, storageError: 'disk' })
    await nextTick()
    expect(wrapper.text()).toContain('могла не сохраниться')
    online.value = false
    store.applyStatus(status)
    await flushPromises()
    expect(wrapper.text()).toContain('когда появится связь')
    expect(api.getDaySummary).not.toHaveBeenCalled()
    api.getDaySummary.mockRejectedValueOnce(new Error('timeout'))
    online.value = true
    await flushPromises()
    expect(wrapper.text()).toContain('Не удалось проверить маршрут')
    await wrapper.findAll('button').at(-1)!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Проверить маршрут')
  }
  finally { wrapper.unmount() }
})

it('does not mark a stale response as complete when it omits the last recorded fix', async () => {
  const { store, wrapper } = setup()

  try {
    api.getDaySummary.mockResolvedValueOnce({ summary: { ...summary, lastPointTs: status.lastFixTsUtc! - 1, review: { count: 0 } } })
    store.applyStatus({ ...status, running: true })
    store.applyStatus(status)
    await flushPromises()
    expect(wrapper.text()).toContain('Не удалось проверить маршрут')
    window.dispatchEvent(new Event('tracking-summaries-changed'))
    await flushPromises()
    expect(wrapper.text()).toContain('Проверить маршрут')
  }
  finally { wrapper.unmount() }
})

it('keeps history limited to map and details even when the day has unresolved sections or pauses', async () => {
  const days = [
    { ...summary, review: { count: 43, pauses: 0, metroTrips: 1, metroDurationMs: 480_000 } },
    { ...summary, dayUtc: '2026-11-16', gapDurationMs: 120_000, review: { count: 0, pauses: 2, metroTrips: 0, metroDurationMs: 0 } },
  ]
  const wrapper = mount(ActivityTrackingDays, {
    props: {
      days,
      isToday: () => false,
      formatDay: (day: string) => day,
      formatDistance: formatActivityDistance,
      formatDuration: formatActivityDuration,
      formatTime: formatActivityTime,
    },
    global: { stubs: { KitBtn: { template: '<button><slot /></button>' } } },
  })

  try {
    expect(wrapper.text()).not.toContain('Проверить')
    expect(wrapper.findAll('button')).toHaveLength(days.length)
    expect(wrapper.findAll('summary').map(item => item.text())).toEqual(['Подробности', 'Подробности'])
    const details = wrapper.findAll('details')[1]!
    details.element.open = true
    await details.trigger('toggle')
    expect(details.text()).toContain('Паузы 2 мин')
    expect(wrapper.emitted('openMap')).toBeUndefined()
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('openMap')).toEqual([[summary.dayUtc]])
  }
  finally { wrapper.unmount() }
})
