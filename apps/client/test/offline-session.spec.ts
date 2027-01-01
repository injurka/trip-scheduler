import type { IDatabaseClient } from '../src/shared/services/api/model/types'
import type { OfflineTripEntry } from '../src/shared/store/offline.store'
import { flushPromises } from '@vue/test-utils'
import { createPinia, getActivePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setDatabaseService } from '../src/plugins/request/lib/service'
import { canOpenSavedTrip, restoreSession } from '../src/plugins/session-restore'
import router from '../src/shared/lib/router'
import { offlineStorageService } from '../src/shared/services/offline/offline-storage.service'
import { refreshTokensIfNeeded } from '../src/shared/services/trpc/auth-token.service'
import { REFRESH_TOKEN_KEY, TOKEN_KEY, useAuthStore, USER_KEY } from '../src/shared/store/auth.store'
import { useOfflineStore } from '../src/shared/store/offline.store'

vi.mock('~/pages/trip/[id]/index.vue', () => ({ default: { render: () => null } }))
vi.mock('~/pages/trip/list.vue', () => ({ default: { render: () => null } }))

const entry = {
  id: 'trip',
  downloadedByUserId: 'alice',
  data: { id: 'trip', shareSlug: 'alps', userId: 'owner' },
} as OfflineTripEntry

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem(USER_KEY, JSON.stringify({ id: 'alice' }))
  localStorage.setItem(TOKEN_KEY, 'access')
  localStorage.setItem(REFRESH_TOKEN_KEY, 'refresh')
  setActivePinia(createPinia())
  vi.stubGlobal('useToast', () => ({ add: vi.fn() }))
  vi.spyOn(offlineStorageService, 'loadAllTrips').mockResolvedValue({ trip: entry })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('opening saved trips during session validation', () => {
  it('unblocks only saved trip routes as soon as the local copy loads, before user.me', async () => {
    const auth = useAuthStore()
    const { promise, resolve } = Promise.withResolvers<typeof auth.user>()
    setDatabaseService({ auth: { me: () => promise } } as unknown as IDatabaseClient)
    const session = restoreSession(getActivePinia()!)
    const navigate = router.push('/trip/alps?day=wednesday')
    await flushPromises()
    expect(router.currentRoute.value.path).not.toBe('/trip/alps')
    await useOfflineStore().initStorage()
    await navigate

    expect(router.currentRoute.value.fullPath).toBe('/trip/alps?day=wednesday')
    expect(auth.isInitialized).toBe(false)
    expect(canOpenSavedTrip(router.resolve('/trip/trip'))).toBe(true)
    expect(canOpenSavedTrip(router.resolve('/trips'))).toBe(true)
    expect(canOpenSavedTrip(router.resolve('/trip/other'))).toBe(false)
    expect(canOpenSavedTrip(router.resolve('/user/alice/settings'))).toBe(false)
    expect(canOpenSavedTrip(router.resolve('/auth/callback'))).toBe(false)

    await router.push('/trips')
    const uncached = router.push('/trip/other')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe('/trips')
    resolve(auth.user)
    await session
    await uncached
    expect(auth.isInitialized).toBe(true)
    expect(router.currentRoute.value.path).toBe('/trip/other')
  })

  it('requires both a local session and a matching account', async () => {
    const auth = useAuthStore()
    await useOfflineStore().initStorage()
    const trip = router.resolve('/trip/trip')
    const list = router.resolve('/trips')
    expect(canOpenSavedTrip(trip)).toBe(true)
    localStorage.setItem(USER_KEY, JSON.stringify({ id: 'bob' }))
    expect(canOpenSavedTrip(trip)).toBe(false)
    expect(canOpenSavedTrip(list)).toBe(false)
    localStorage.setItem(USER_KEY, JSON.stringify({ id: 'alice' }))
    auth.clearTokens()
    expect(canOpenSavedTrip(trip)).toBe(false)
    auth.clearAuth()
    expect(canOpenSavedTrip(list)).toBe(false)
  })

  it.each([503, 401])('keeps saved data accessible on temporary refresh failure but respects invalid credentials (%i)', async (httpStatus) => {
    const auth = useAuthStore()
    await useOfflineStore().initStorage()
    const refresh = vi.fn().mockRejectedValue({ data: { httpStatus } })
    setDatabaseService({ auth: { refresh } } as unknown as IDatabaseClient)
    expect(await refreshTokensIfNeeded()).toBe(false)
    expect(refresh).toHaveBeenCalledOnce()
    expect(canOpenSavedTrip(router.resolve('/trip/trip'))).toBe(httpStatus === 503)
    expect(auth.isAuthenticated).toBe(httpStatus === 503)
  })
})
