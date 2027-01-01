import type { ReviewTrip, ReviewTripOption } from '../src/shared/types/models/destination-review'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ReviewTripsDialog from '../src/components/04.features/account/destination-review/ui/dialogs/review-trips-dialog.vue'

const api = { destinationReviews: { getTripOptions: vi.fn(), getTripDays: vi.fn() } }

vi.mock('~/plugins/request', () => ({
  useRequest: ({ fn }: { fn: (db: typeof api) => unknown }) => fn(api),
}))
vi.mock('@iconify/vue', () => ({ Icon: { template: '<span />' } }))

const option: ReviewTripOption = {
  title: 'Тайвань',
  visibility: 'private',
  startDate: '2026-04-10',
  endDate: '2026-04-15',
  matchesCity: true,
  hasGallery: true,
  tripId: 'spring',
}
const options = [option, ...Array.from({ length: 5 }, (_, i) => ({
  ...option,
  title: `Китай ${i}`,
  tripId: String(i),
  matchesCity: false,
}))]
const day = { date: '2026-04-13', title: 'Прогулка', mediaCount: 12 }
const { getTripOptions, getTripDays } = api.destinationReviews

function render(modelValue: ReviewTrip[] = []) {
  return mount(ReviewTripsDialog, {
    props: { cityId: 'city', cityName: 'Тайнань', visible: true, modelValue },
    global: {
      stubs: { KitDialogWithClose: { template: '<div><slot /><slot name="footer" /></div>' } },
    },
  })
}

enableAutoUnmount(afterEach)
beforeEach(() => {
  vi.resetAllMocks()
  getTripOptions.mockResolvedValue(options)
  getTripDays.mockResolvedValue([day])
})

describe('review trip picker', () => {
  it('loads only requested days and applies selections across searches', async () => {
    const wrapper = render()
    await flushPromises()
    expect(getTripOptions).toHaveBeenCalledWith('city')
    expect(getTripDays).not.toHaveBeenCalled()
    await wrapper.get('.expand').trigger('click')
    await flushPromises()
    expect(getTripDays).toHaveBeenCalledWith('spring')
    expect(wrapper.get('.media').text()).toBe('12')
    await wrapper.get('.day [role="checkbox"]').trigger('click')
    expect(wrapper.get('.trip-choice [role="checkbox"]').attributes('aria-checked')).toBe('true')
    await wrapper.get('input').setValue('китай 3')
    expect(wrapper.findAll('.trip')).toHaveLength(1)
    await wrapper.get('.trip-choice [role="checkbox"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await wrapper.get('button.kit-btn').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0][0]).toMatchObject([
      { tripId: 'spring', dates: [day.date] },
      { tripId: '3', dates: [] },
    ])
  })

  it('preserves the original selection on errors and allows removing a date after its last photo is gone', async () => {
    const saved = [{ ...option, dates: [day.date] }]
    getTripOptions.mockResolvedValueOnce(null)
    getTripDays.mockResolvedValueOnce(null).mockResolvedValueOnce([])
    const wrapper = render(saved)
    await flushPromises()
    expect(wrapper.get('button.kit-btn--solid').attributes('disabled')).toBeDefined()
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    await wrapper.get('.expand').trigger('click')
    await flushPromises()
    await wrapper.get('.days button').trigger('click')
    await flushPromises()
    expect(wrapper.get('.day [role="checkbox"]').attributes('aria-checked')).toBe('true')
    await wrapper.get('.day [role="checkbox"]').trigger('click')
    await wrapper.get('button.kit-btn--solid').trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0][0]).toMatchObject([{ tripId: 'spring', dates: [] }])
    expect(saved[0].dates).toEqual([day.date])
  })
})
