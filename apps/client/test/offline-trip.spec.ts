import type { IDatabaseClient } from '../src/shared/services/api/model/types'
import type { OfflineTripEntry } from '../src/shared/store/offline.store'
import type { TripWithDays } from '../src/shared/types/models/trip'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ETripPlanKeys, useTripPlanStore } from '../src/components/04.features/trip-info/trip-plan/store'
import { useDayNotesStore } from '../src/components/04.features/trip-info/trip-plan/store/day-notes.store'
import { useRequestStore } from '../src/plugins/request'
import { setDatabaseService } from '../src/plugins/request/lib/service'
import { setForcedOffline } from '../src/shared/lib/connectivity'
import { offlineStorageService } from '../src/shared/services/offline/offline-storage.service'
import { EAuthRequestKeys, useAuthStore } from '../src/shared/store/auth.store'
import { useOfflineStore } from '../src/shared/store/offline.store'

function trip(title = 'Сохранено'): TripWithDays {
  return {
    id: 'trip',
    title,
    userId: 'owner',
    shareSlug: 'route',
    sections: [{ id: 'one', title }],
    days: ['b', 'a'].map((id, index) => ({
      id,
      tripId: 'trip',
      date: index ? '2025-04-01' : '2025-04-02',
      note: title,
      activities: [],
    })),
  } as unknown as TripWithDays
}

const getTrip = vi.fn()
const sections = vi.fn()
const write = vi.fn()

beforeEach(() => {
  localStorage.setItem('auth_user', JSON.stringify({ id: 'alice' }))
  setActivePinia(createPinia())
  vi.stubGlobal('useToast', () => ({ add: vi.fn(), error: vi.fn() }))
  setDatabaseService({ trips: { getByIdWithDays: getTrip } } as unknown as IDatabaseClient)
  const store = useOfflineStore()
  store.isInitialized = true
  store.savedTrips.trip = {
    id: 'trip',
    downloadedByUserId: 'alice',
    savedAt: 10,
    data: trip(),
    cacheName: 'media',
    mapCacheName: 'tiles',
    notes: [{ id: 'note' }],
  } as OfflineTripEntry
  vi.spyOn(offlineStorageService, 'saveTrip').mockImplementation(write)
})

afterEach(() => {
  setForcedOffline(false)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  localStorage.clear()
})

describe('opening a saved trip', () => {
  it('renders synchronously before the response, then updates only the plan and keeps navigation and staged notes', async () => {
    const plan = useTripPlanStore()
    const offline = useOfflineStore()
    const notes = useDayNotesStore()
    const { promise, resolve } = Promise.withResolvers<TripWithDays>()
    getTrip.mockReturnValue(promise)
    const pending = plan.fetchTripDetails('trip', 'a', sections)
    expect(plan.trip?.title).toBe('Сохранено')
    expect(plan.days.map(d => d.id)).toEqual(['a', 'b'])
    expect(plan.currentDayId).toBe('a')
    expect(plan.isLoading).toBe(false)
    expect(plan.isRefreshingTrip).toBe(true)
    expect(sections).toHaveBeenCalledWith(trip().sections)
    plan.days[0].note = 'screen'
    expect(offline.savedTrips.trip.data.days[1].note).toBe('Сохранено')
    plan.setCurrentDay('b')
    notes.stage('a', 'local')
    resolve(trip('Обновлено'))
    await pending
    await flushPromises()
    expect(plan.isShowingSavedTrip).toBe(false)
    expect(plan.currentDayId).toBe('b')
    expect(plan.trip?.title).toBe('Обновлено')
    expect(notes.notes.get('a')).toBe('local')
    expect(notes.notes.get('b')).toBe('Обновлено')
    expect(sections).toHaveBeenLastCalledWith(trip('Обновлено').sections)
    expect(write).toHaveBeenCalledOnce()
    expect(offline.savedTrips.trip).toMatchObject({
      savedAt: 10,
      planSyncedAt: expect.any(Number),
      data: trip('Обновлено'),
      notes: [{ id: 'note' }],
      mapCacheName: 'tiles',
      cacheName: 'media',
    })
  })

  it('opens by share slug offline, then retries without rewriting identical data', async () => {
    const plan = useTripPlanStore()
    setForcedOffline(true)
    await plan.fetchTripDetails('route', 'b', sections)
    expect(plan.trip?.id).toBe('trip')
    expect(plan.isShowingSavedTrip).toBe(true)
    expect(getTrip).not.toHaveBeenCalled()
    setForcedOffline(false)
    getTrip.mockResolvedValue(trip())
    await plan.fetchTripDetails('route', 'b', sections)
    expect(plan.isShowingSavedTrip).toBe(false)
    expect(write).not.toHaveBeenCalled()
  })

  it('keeps the copy on network failure, allows retry and preserves return to overview', async () => {
    const plan = useTripPlanStore()
    getTrip.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(trip('new'))
    await plan.fetchTripDetails('trip', 'a', sections)
    expect(plan.isShowingSavedTrip).toBe(true)
    expect(plan.fetchError).toBeNull()
    expect(plan.isRefreshingTrip).toBe(false)
    const retry = plan.fetchTripDetails('trip', 'a', sections)
    plan.setCurrentDay('')
    await retry
    expect(plan.trip?.title).toBe('new')
    expect(plan.currentDayId).toBeNull()
  })

  it('does not revive a removed copy or an aborted request', async () => {
    const plan = useTripPlanStore()
    const offline = useOfflineStore()
    const { promise, resolve } = Promise.withResolvers<TripWithDays>()
    getTrip.mockReturnValueOnce(promise)
    const slow = plan.fetchTripDetails('trip', 'a', sections)
    await flushPromises()
    useRequestStore().abort(ETripPlanKeys.FETCH_TRIP_DETAILS)
    expect(plan.isRefreshingTrip).toBe(false)
    resolve(trip('stale'))
    await slow
    expect(plan.trip?.title).toBe('Сохранено')
    getTrip.mockResolvedValue(trip('new'))
    const retry = plan.fetchTripDetails('trip', 'a', sections)
    delete offline.savedTrips.trip
    await retry
    expect(plan.trip?.title).toBe('new')
    expect(write).not.toHaveBeenCalled()
  })

  it('drops an old response when switching to an uncached trip', async () => {
    const plan = useTripPlanStore()
    const { promise, resolve } = Promise.withResolvers<TripWithDays>()
    getTrip.mockReturnValueOnce(promise).mockResolvedValueOnce({ ...trip('other'), id: 'other' })
    const slow = plan.fetchTripDetails('trip', 'a', sections)
    await flushPromises()
    const next = plan.fetchTripDetails('other', undefined, sections)
    expect(plan.trip).toBeNull()
    expect(plan.isLoading).toBe(true)
    await next
    resolve(trip('stale'))
    await slow
    expect(plan.trip?.id).toBe('other')
    expect(write).not.toHaveBeenCalled()
  })

  it('retains a private copy through a guest 403 and retries once after the same session refreshes', async () => {
    const auth = useAuthStore()
    auth.tokenPair = { accessToken: 'expired', refreshToken: 'refresh' }
    const plan = useTripPlanStore()
    getTrip.mockRejectedValueOnce({ data: { httpStatus: 403 } }).mockResolvedValueOnce(trip('renewed'))
    const reading = plan.fetchTripDetails('trip', 'a', sections)
    await flushPromises()
    expect(plan.isShowingSavedTrip).toBe(true)
    expect(getTrip).toHaveBeenCalledOnce()
    auth.tokenPair.accessToken = 'renewed'
    auth.isInitialized = true
    await reading
    expect(getTrip).toHaveBeenCalledTimes(2)
    expect(plan.trip?.title).toBe('renewed')
    expect(plan.currentDayId).toBe('a')
  })

  it('retains a private copy when the session check failed in transit after a guest 403', async () => {
    const auth = useAuthStore()
    auth.tokenPair = { accessToken: 'old', refreshToken: 'refresh' }
    const plan = useTripPlanStore()
    getTrip.mockRejectedValueOnce({ data: { httpStatus: 403 } })
    const reading = plan.fetchTripDetails('trip', undefined, sections)
    await flushPromises()
    useRequestStore().setStatus(EAuthRequestKeys.ME, 'error')
    auth.isInitialized = true
    await reading
    expect(getTrip).toHaveBeenCalledOnce()
    expect(plan.isShowingSavedTrip).toBe(true)
    expect(plan.trip?.title).toBe('Сохранено')
  })

  it('honors a confirmed forbidden response without replaying unchanged credentials', async () => {
    const auth = useAuthStore()
    auth.tokenPair = { accessToken: 'valid' }
    const plan = useTripPlanStore()
    getTrip.mockRejectedValueOnce({ data: { httpStatus: 403 } })
    const reading = plan.fetchTripDetails('trip', undefined, sections)
    await flushPromises()
    auth.isInitialized = true
    await reading
    expect(getTrip).toHaveBeenCalledOnce()
    expect(plan.trip).toBeNull()
  })

  it('stops a pending session retry when the user cancels the refresh', async () => {
    const auth = useAuthStore()
    auth.tokenPair = { accessToken: 'old' }
    const plan = useTripPlanStore()
    getTrip.mockRejectedValueOnce({ data: { httpStatus: 403 } })
    const reading = plan.fetchTripDetails('trip', undefined, sections)
    await flushPromises()
    useRequestStore().abort(ETripPlanKeys.FETCH_TRIP_DETAILS)
    await reading
    auth.tokenPair.accessToken = 'new'
    auth.isInitialized = true
    expect(plan.isShowingSavedTrip).toBe(true)
    expect(getTrip).toHaveBeenCalledOnce()
  })

  it('never uses another account’s saved copy', async () => {
    useOfflineStore().savedTrips.trip.downloadedByUserId = 'bob'
    setForcedOffline(true)
    const plan = useTripPlanStore()
    await plan.fetchTripDetails('trip', 'a', sections)
    expect(plan.trip).toBeNull()
    expect(getTrip).not.toHaveBeenCalled()
  })

  it('keeps the previous persisted snapshot if writing a fresh route fails', async () => {
    const plan = useTripPlanStore()
    write.mockRejectedValueOnce(new DOMException('quota', 'QuotaExceededError'))
    getTrip.mockResolvedValueOnce(trip('new'))
    await plan.fetchTripDetails('trip', 'a', sections)
    await flushPromises()
    expect(plan.trip?.title).toBe('new')
    expect(useOfflineStore().savedTrips.trip.data.title).toBe('Сохранено')
  })
})
