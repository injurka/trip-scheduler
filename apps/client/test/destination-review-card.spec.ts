import type { DestinationReview } from '../src/shared/types/models/destination-review'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { hasOpenModals, waitForDialogHistory } from '../src/components/01.kit/kit-dialog-with-close'
import DestinationReviewCard from '../src/components/04.features/account/destination-review/ui/components/destination-review-card.vue'

vi.mock('@iconify/vue', () => ({ Icon: { template: '<span />' } }))
vi.mock('~/components/01.kit/kit-map', () => ({ KitMap: { template: '<div />' } }))
vi.mock('~/components/01.kit/kit-inline-md-editor', () => ({ KitInlineMdEditorWrapper: { template: '<div />' } }))
vi.mock('~/shared/lib/offline-cache', () => ({ getOfflineImageUrl: async () => null }))
vi.mock('~/shared/lib/env', () => ({ SERVER_URL: '' }))
vi.mock('~/plugins/request', () => ({}))
vi.mock('~/shared/composables/use-store', () => ({ useAppStore: vi.fn() }))

enableAutoUnmount(afterEach)

const review: DestinationReview = {
  id: 'review',
  trips: [],
  type: 'city',
  userId: 'traveller',
  countryId: 'TW',
  geoPlaceId: 'city',
  content: null,
  coverUrl: null,
  coverVariants: null,
  createdAt: '2025-03-02',
  updatedAt: '2025-03-02',
  city: 'Тайнань',
  country: { id: 'TW', name: 'Тайвань', flagUrl: null, sourceCode: 'TW' },
  latitude: 23,
  longitude: 120,
  metrics: { food: 5, food_comment: 'Ночной рынок', nature: 3 },
}

function render(isOwner = true) {
  return mount(DestinationReviewCard, {
    attachTo: document.body,
    props: { review, isOwner },
  })
}

describe('destination review card', () => {
  it('lets the owner edit without opening the preview first', async () => {
    const wrapper = render()
    await wrapper.get('button[aria-label^="Редактировать"]').trigger('click')
    expect(wrapper.emitted('edit')).toEqual([[review]])
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it.each(['edit', 'delete'] as const)('closes the preview and restores focus before requesting %s', async (action) => {
    const wrapper = render()
    const opener = wrapper.get('.open-review')
    await opener.trigger('click')
    await flushPromises()

    const button = document.querySelector<HTMLButtonElement>(`[role="dialog"] .dialog-footer .${action}-review`)!

    if (action === 'edit')
      expect(button.textContent).toContain('Редактировать')

    button.click()
    button.click()
    await waitForDialogHistory()
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(hasOpenModals()).toBe(false)
    expect(document.activeElement).toBe(opener.element)
    expect(wrapper.emitted(action)).toEqual([[action === 'edit' ? review : review.id]])
  })

  it('keeps the preview read-only on another profile and counts only selected ratings', async () => {
    const wrapper = render(false)
    await wrapper.setProps({ selectedMetrics: ['nature'] })
    expect(wrapper.get('.rating-number').text()).toBe('3.0')
    expect(wrapper.find('button[aria-label^="Редактировать"]').exists()).toBe(false)
    await wrapper.get('article').trigger('click')
    await flushPromises()
    const preview = document.querySelector('[role="dialog"]')!
    expect(preview.textContent).toContain('Ночной рынок')
    expect(preview.querySelector('.dialog-footer')).toBeNull()
    preview.querySelector<HTMLButtonElement>('[aria-label^="Закрыть"]')!.click()
    await waitForDialogHistory()
    expect(wrapper.emitted('edit')).toBeUndefined()
    expect(wrapper.emitted('delete')).toBeUndefined()
  })

  it('opens the selected date in the gallery after closing a guest preview', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: {} },
        { path: '/trip/:id', name: 'trip-info', component: {} },
      ],
    })
    await router.push('/')
    const trip = {
      tripId: 'spring',
      title: 'Тайвань',
      visibility: 'public' as const,
      startDate: '2026-03-12',
      endDate: '2026-03-20',
      dates: Array.from({ length: 8 }, (_, index) => `2026-03-${13 + index}`),
      hasGallery: true,
    }
    const wrapper = mount(DestinationReviewCard, {
      attachTo: document.body,
      props: { review: { ...review, trips: [trip, { ...trip, tripId: 'winter', hasGallery: false }] }, isOwner: false },
      global: { plugins: [router] },
    })
    await wrapper.get('article').trigger('click')
    await flushPromises()
    const preview = document.querySelector('[role="dialog"]')!
    expect(preview.querySelector('.trip-link')?.getAttribute('href')).toBe('/trip/spring?section=gallery')
    expect(preview.querySelectorAll('.trip-link')[1].getAttribute('href')).toBe('/trip/winter')
    expect(preview.querySelectorAll('.day-link')).toHaveLength(5)
    const more = preview.querySelector<HTMLButtonElement>('.more-days')!
    expect(more.textContent).toContain('Ещё 3')
    more.click()
    await flushPromises()
    expect(preview.querySelectorAll('.day-link')).toHaveLength(8)
    expect(more.getAttribute('aria-expanded')).toBe('true')
    more.click()
    await flushPromises()
    expect(preview.querySelectorAll('.day-link')).toHaveLength(5)
    const link = preview.querySelector<HTMLAnchorElement>('.day-link')!
    expect(link.textContent).toContain('13 мар')
    link.click()
    await waitForDialogHistory()
    await flushPromises()
    expect(hasOpenModals()).toBe(false)
    expect(router.currentRoute.value.fullPath).toBe('/trip/spring?section=gallery&galleryDay=2026-03-13')
  })

  it('resolves a storage key only once and prefers the compact cover over the original', async () => {
    const wrapper = render()
    await wrapper.setProps({
      review: {
        ...review,
        type: 'country',
        city: null,
        geoPlaceId: null,
        coverUrl: 'https://example.com/original.jpg',
        coverVariants: { medium: 'reviews/cover.webp', large: 'reviews/large.webp' },
      },
    })
    expect(wrapper.get('.place-name').text()).toBe('Тайвань')
    expect(wrapper.get('img.image').attributes('src')).toBe('/image/reviews/cover.webp')
    expect(wrapper.find('source').exists()).toBe(false)

    await wrapper.setProps({ review: { ...review, coverUrl: 'https://example.com/photo.jpg' } })
    expect(wrapper.get('img.image').attributes('src')).toBe('https://example.com/photo.jpg')
  })
})
