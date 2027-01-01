import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { ProfileView } from '../src/components/05.modules/account/profile'

const getById = vi.fn()

vi.mock('@iconify/vue', () => ({ Icon: { render: () => null } }))
vi.mock('~/plugins/request/lib/service', () => ({
  getDatabaseService: () => ({ user: { getById } }),
}))
vi.mock('~/shared/store/auth.store', () => ({
  useAuthStore: () => ({ user: { id: 'me' } }),
}))
vi.mock('~/components/04.features/account/trip-map', () => ({ TripMapView: { render: () => null } }))
vi.mock('~/components/04.features/account/highlights', () => ({ HighlightsFeedView: { render: () => null } }))
vi.mock('~/components/04.features/account/destination-review', () => ({ DestinationReviewsView: { render: () => null } }))
vi.mock('~/components/04.features/account/open-trips', () => ({
  OpenTripsView: defineComponent({
    props: ['userId'],
    setup(props) {
      // The real tab passes this id to useOpenTrips once, when it mounts.
      const userId = props.userId

      return () => h('div', { class: 'open-trips' }, userId)
    },
  }),
}))

enableAutoUnmount(afterEach)

async function mountProfile(id: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/user/:id', component: ProfileView }],
  })
  await router.push(`/user/${id}?tab=open-trips`)
  const wrapper = mount(ProfileView, { global: { plugins: [createPinia(), router] } })

  return { wrapper, router }
}

describe('profile loading', () => {
  it('keeps the cover and tabs mounted while transitioning from placeholders to the owner profile', async () => {
    const request = Promise.withResolvers<unknown>()
    getById.mockReturnValueOnce(request.promise)
    const { wrapper } = await mountProfile('me')
    const header = wrapper.get('.profile-header').element
    const tab = wrapper.get('.open-trips').element

    expect(wrapper.get('.profile-view').attributes('aria-busy')).toBe('true')
    expect(wrapper.find('.profile-avatar.kit-skeleton').exists()).toBe(true)
    expect(wrapper.find('.user-name.kit-skeleton').exists()).toBe(true)
    expect(wrapper.find('.user-status .kit-skeleton').exists()).toBe(true)
    expect(wrapper.findAll('.stats-widget .kit-skeleton')).toHaveLength(2)
    expect(wrapper.find('.profile-action-btn').exists()).toBe(false)

    request.resolve({ id: 'me', name: 'Ирина', _count: { trips: 5 } })
    await flushPromises()

    expect(wrapper.get('.profile-header').element).toBe(header)
    expect(wrapper.get('.open-trips').element).toBe(tab)
    expect(wrapper.get('.profile-view').attributes('aria-busy')).toBe('false')
    expect(wrapper.find('.profile-cover .kit-skeleton').exists()).toBe(false)
    expect(wrapper.get('h1').text()).toBe('Ирина')
    expect(wrapper.get('.stat-value').text()).toBe('5')
    expect(wrapper.findAll('.profile-action-btn')).toHaveLength(2)
  })

  it('clears the old profile and cached tabs immediately when another user is selected', async () => {
    const request = Promise.withResolvers<unknown>()
    getById.mockResolvedValueOnce({ id: 'me', name: 'Ирина' }).mockReturnValueOnce(request.promise)
    const { wrapper, router } = await mountProfile('me')
    await flushPromises()
    expect(wrapper.get('.open-trips').text()).toBe('me')

    await router.push('/user/other?tab=open-trips')
    expect(wrapper.get('.open-trips').text()).toBe('other')
    expect(wrapper.text()).not.toContain('Ирина')
    expect(wrapper.find('.profile-sidebar').exists()).toBe(false)
    expect(wrapper.find('.actions-section').exists()).toBe(false)
    expect(wrapper.find('.profile-header .kit-skeleton').exists()).toBe(true)

    request.resolve({ id: 'other', name: 'Олег' })
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('Олег')
  })

  it('lets the user retry after a failed request', async () => {
    const request = Promise.withResolvers<unknown>()
    getById.mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(request.promise)
    const { wrapper } = await mountProfile('other')
    await flushPromises()

    expect(wrapper.find('.profile-view').exists()).toBe(false)
    await wrapper.get('.error-placeholder button').trigger('click')
    expect(wrapper.find('.profile-header .kit-skeleton').exists()).toBe(true)

    request.resolve({ id: 'other', name: 'Олег' })
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('Олег')
  })
})
