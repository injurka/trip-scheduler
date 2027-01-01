import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ActivityBreakdownList from '../src/components/03.domain/activity-day-summary/activity-breakdown-list.vue'
import Widget from '../src/components/04.features/trip-info/trip-overview/ui/content/trip-statistics-widget.vue'

vi.mock('@iconify/vue', () => ({ Icon: { template: '<svg />' } }))
const api = vi.hoisted(() => ({ query: vi.fn(), mutate: vi.fn() }))
vi.mock('~/shared/services/trpc/trpc.service', () => ({ trpc: { trip: { getStatistics: { query: api.query }, refreshStatistics: { mutate: api.mutate } } } }))
vi.mock('~/components/01.kit/kit-btn', () => ({ KitBtn: { props: ['disabled'], template: '<button :disabled="disabled"><slot /></button>' } }))
const saved = {
  computedAt: '2026-11-11T10:00:00Z',
  startDate: '2026-11-11',
  endDate: '2026-11-12',
  photos: 42,
  videos: 2,
  favoritePhotos: 4,
  textMemories: 8,
  notes: 2,
  documents: 3,
  plannedActivities: 7,
  plannedPlaces: 2,
  trackedDays: 0,
  distanceM: {
    walk: 0,
    bike: 0,
    vehicle: 0,
    rail: 0,
    unknown: 0,
  },
  movingDurationMs: 0,
  longestDay: null,
}
const props = { tripId: 'trip', canEdit: true, startDate: saved.startDate, endDate: saved.endDate }

beforeEach(() => {
  api.query.mockReset()
  api.mutate.mockReset()
})
describe('trip statistics widget', () => {
  it('loads the snapshot without triggering a recalculation', async () => {
    api.query.mockResolvedValue(saved)
    const wrapper = mount(Widget, { props })
    await flushPromises()
    expect(wrapper.text()).toContain('42')
    expect(wrapper.text()).toContain('Пока нет загруженных GPS-треков')
    expect(api.mutate).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('creates the first snapshot only when the refresh button is clicked', async () => {
    api.query.mockResolvedValue(null)
    api.mutate.mockResolvedValue(saved)
    const wrapper = mount(Widget, { props })
    await flushPromises()
    expect(wrapper.find('.empty').exists()).toBe(true)
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(api.mutate).toHaveBeenCalledWith({ tripId: 'trip' })
    expect(wrapper.find('.highlights').exists()).toBe(true)
    wrapper.unmount()
  })
  it('shows refresh controls and calculation metadata only while editing', async () => {
    api.query.mockResolvedValue(saved)
    const wrapper = mount(Widget, { props: { ...props, canEdit: false } })
    await flushPromises()
    expect(wrapper.find('button').exists()).toBe(false)
    expect(wrapper.find('footer').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Обновлено')
    await wrapper.setProps({ canEdit: true })
    expect(wrapper.find('button').exists()).toBe(true)
    expect(wrapper.find('footer').exists()).toBe(true)
    await wrapper.setProps({ canEdit: false })
    expect(wrapper.find('footer').exists()).toBe(false)
    expect(api.query).toHaveBeenCalledTimes(1)
    expect(api.mutate).not.toHaveBeenCalled()
    wrapper.unmount()
  })
  it('keeps the previous snapshot if recalculation fails', async () => {
    api.query.mockResolvedValue(saved)
    api.mutate.mockRejectedValue(new Error('Попробуйте позже'))
    const wrapper = mount(Widget, { props })
    await flushPromises()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toContain('Попробуйте позже')
    expect(wrapper.find('.highlights').exists()).toBe(true)
    wrapper.unmount()
  })

  it('shows the estimated subway distance separately without inflating measured totals or shares', async () => {
    api.query.mockResolvedValue({
      ...saved,
      trackedDays: 1,
      distanceM: { ...saved.distanceM, walk: 2000 },
      estimatedMetroDistanceM: 4527,
      estimatedMetroDurationMs: 480_000,
    })
    const wrapper = mount(Widget, { props })
    await flushPromises()
    expect(wrapper.get('.highlights').text()).toContain('2 км')
    expect(wrapper.text()).toContain('Метро без GPS · ≈ 4,5 км за 8 мин')
    expect(wrapper.findAll('.mode')).toHaveLength(1)
    expect(wrapper.get('.mode').text()).toContain('100%')
    wrapper.unmount()
  })
  it('shows formatted speed by activity after refreshing a saved snapshot', async () => {
    const previous = { ...saved, trackedDays: 1, distanceM: { ...saved.distanceM, walk: 2000, metro: 1000 } }
    api.query.mockResolvedValue(previous)
    api.mutate.mockResolvedValue({ ...previous, speedByActivity: { walk: { medianKmh: 4.8, p25Kmh: 4.2, p75Kmh: 5.3 } } })
    const wrapper = mount(Widget, { props })
    await flushPromises()
    expect(wrapper.text()).toContain('Обновите данные, чтобы рассчитать скорость')
    await wrapper.get('button').trigger('click')
    await flushPromises()
    const modes = wrapper.findAll('.mode')
    const walk = modes.find(mode => mode.text().includes('Пешком'))
    expect(walk?.text()).toContain('4,8 км/ч')
    expect(walk?.get('.mode-speed span').text()).toBe('4,2–5,3 км/ч')
    expect(wrapper.text()).toContain('диапазон для центральных 50%')
    const metro = modes.find(mode => mode.text().includes('Метро'))
    expect(metro?.get('.mode-speed').text()).toBe('Мало замеров')
    expect(wrapper.findAll('.mode-speed')).toHaveLength(2)
    wrapper.unmount()
  })
})

it('keeps short movements and elapsed rest visible but skips empty activities', () => {
  const wrapper = mount(ActivityBreakdownList, {
    props: {
      activities: [
        { activity: 'unknown', distanceM: 65, durationMs: 120_000, segmentCount: 1 },
        { activity: 'metro', distanceM: 0, durationMs: 0, segmentCount: 0 },
        { activity: 'bike', distanceM: 15, durationMs: 15_000, segmentCount: 1 },
        { activity: 'bus', distanceM: 100, durationMs: 60_000, segmentCount: 1 },
        { activity: 'still', distanceM: 0, durationMs: 600_000, segmentCount: 1 },
      ],
      formatDistance: meters => String(meters),
      formatDuration: ms => String(ms),
    },
  })
  expect(wrapper.findAll('.activity-name').map(item => item.text())).toEqual(['Другое', 'Велосипед', 'Автобус', 'Покой'])
  wrapper.unmount()
})
