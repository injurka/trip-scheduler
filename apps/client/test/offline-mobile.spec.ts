import type { IDatabaseClient } from '../src/shared/services/api/model/types'
import type { OfflineTripEntry } from '../src/shared/store/offline.store'
import type { Trip } from '../src/shared/types/models/trip'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, getActivePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TripsHub } from '../src/components/05.modules/trips-hub'
import { setDatabaseService } from '../src/plugins/request/lib/service'
import { canOpenSavedTrip, restoreSession } from '../src/plugins/session-restore'
import { getOfflineCachePrefix, OFFLINE_CACHE_READY_URL } from '../src/shared/lib/offline-cache'
import router from '../src/shared/lib/router'
import { offlineStorageService } from '../src/shared/services/offline/offline-storage.service'
import { TOKEN_KEY, useAuthStore, USER_KEY } from '../src/shared/store/auth.store'
import { useOfflineStore } from '../src/shared/store/offline.store'
import { memoryCaches } from './helpers/offline-browser'

vi.mock('~/shared/lib/env', async importOriginal => ({
  ...await importOriginal<typeof import('../src/shared/lib/env')>(),
  isMobileApp: true,
  isTauri: true,
}))
vi.mock('~/pages/trip/list.vue', () => ({ default: { render: () => null } }))
vi.mock('@iconify/vue', () => ({ Icon: { render: () => null } }))

const prefix = getOfflineCachePrefix('alice')
const entry = {
  id: 'trip',
  downloadedByUserId: 'alice',
  cacheName: `${prefix}trip-${crypto.randomUUID()}`,
  data: { id: 'trip', userId: 'alice' },
} as OfflineTripEntry

beforeEach(() => {
  localStorage.setItem(USER_KEY, JSON.stringify({ id: 'alice' }))
  localStorage.setItem(TOKEN_KEY, 'access')
  setActivePinia(createPinia())
  vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
  vi.stubGlobal('caches', memoryCaches().api)
  vi.spyOn(offlineStorageService, 'loadAllTrips').mockResolvedValue({ trip: entry })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('opens the device list from the Android launcher before a stalled session responds', async () => {
  const auth = useAuthStore()
  const profile = Promise.withResolvers<typeof auth.user>()
  setDatabaseService({ auth: { me: () => profile.promise } } as unknown as IDatabaseClient)
  const session = restoreSession(getActivePinia()!)
  const navigation = router.push('/')
  await flushPromises()
  expect(canOpenSavedTrip(router.resolve('/'))).toBe(false)
  await useOfflineStore().initStorage()
  await navigation
  expect(auth.isInitialized).toBe(false)
  expect(router.currentRoute.value.path).toBe('/trips')
  expect(canOpenSavedTrip(router.resolve('/user/alice/settings'))).toBe(false)
  profile.resolve(auth.user)
  await session
})

it.each(['my', 'public'])('shows skeletons on the %s tab while keeping saved trips accessible from the header', async (tab) => {
  localStorage.setItem('trips-hub-active-tab', tab)
  vi.stubGlobal('useAppStore', () => useAuthStore())
  vi.stubGlobal('useDisplay', () => ({ mdAndUp: false, smAndDown: true }))
  await useOfflineStore().initStorage()
  const list = Promise.withResolvers<Trip[]>()
  setDatabaseService({ trips: { getAll: () => list.promise } } as unknown as IDatabaseClient)
  const wrapper = mount(TripsHub, {
    global: {
      plugins: [getActivePinia()!, router],
      stubs: { CreateTripFlow: true, CreateAiTripFlow: true },
    },
  })

  expect(wrapper.find('.hub-header [aria-label="Путешествия на устройстве"]').exists()).toBe(true)
  expect(wrapper.find('.trip-list-wrapper[aria-busy="true"] .kit-skeleton').exists()).toBe(true)
  await flushPromises()
  expect(wrapper.find('.hub-content .kit-skeleton').exists()).toBe(true)
  expect(wrapper.text()).not.toContain('Обновляем список поездок')

  list.resolve([])
  await flushPromises()
  expect(wrapper.find('.hub-content .kit-skeleton').exists()).toBe(false)
  expect(wrapper.text()).toContain('Путешествий пока нет')
  wrapper.unmount()
})

it('removes abandoned native downloads without touching referenced, ready, map or other-account caches', async () => {
  const store = useOfflineStore()
  await store.initStorage()
  const abandoned = `${prefix}trip-${crypto.randomUUID()}`
  const ready = `${prefix}old-${crypto.randomUUID()}`
  const map = `${prefix}trip-map`
  const other = `${getOfflineCachePrefix('bob')}trip-${crypto.randomUUID()}`
  await caches.open(abandoned)
  await caches.open(entry.cacheName!)
  await caches.open(map)
  await caches.open(other)
  await (await caches.open(ready)).put(OFFLINE_CACHE_READY_URL, Response.json({ savedAt: 123 }))
  await store.verifyOfflineFiles(true)
  expect(await caches.keys()).toEqual([entry.cacheName, map, other, ready])
})
