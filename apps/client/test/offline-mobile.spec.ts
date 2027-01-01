import type { IDatabaseClient } from '../src/shared/services/api/model/types'
import type { OfflineTripEntry } from '../src/shared/store/offline.store'
import { flushPromises } from '@vue/test-utils'
import { createPinia, getActivePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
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
