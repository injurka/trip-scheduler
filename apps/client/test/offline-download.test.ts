import type { TripDocumentResponse, TripNote } from '../src/shared/services/api/model/types'
import type { TripMedia, TripWithDays } from '../src/shared/types/models/trip'
import { beforeEach, describe, expect, it, mock, spyOn } from 'bun:test'
import { createPinia, setActivePinia } from 'pinia'
import { toRaw } from 'vue'
import { offlineStorageService } from '../src/shared/services/offline/offline-storage.service'
import { memoryCaches, MemoryStorage } from './helpers/offline-browser'

const planOnly = { includeMedia: false, includeNotes: false, includeDocuments: false, includeMapTiles: false }
let fetchTrip: () => Promise<TripWithDays>
let notes: TripNote[] = []
let documents: TripDocumentResponse[] = []
let media: TripMedia[] = []
let tileUrls: string[] = []
let failedUrl = ''
let content = 'first'
let fetched: string[] = []
const warnings: string[] = []
const toast = {
  success() {},
  info() {},
  error() {},
  warn(message: string) {
    warnings.push(message)
  },
}
mock.module('~/shared/composables/use-toast', () => ({ useToast: () => toast }))
mock.module('~/shared/services/trpc/trpc.service', () => ({
  trpc: {
    trip: { getByIdWithDays: { query: () => fetchTrip() } },
    note: { getByTripId: { query: async () => notes } },
    image: { listDocuments: { query: async () => documents }, listByTrip: { query: async () => media } },
  },
}))
mock.module('~/shared/lib/offline-map', () => ({ planOfflineMap: async () => tileUrls }))
const { useOfflineStore } = await import('../src/shared/store/offline.store')
const { findOfflineMediaResponse } = await import('../src/shared/lib/offline-cache')
let cache = memoryCaches()
function trip(): TripWithDays {
  return {
    id: 'trip',
    userId: 'alice',
    title: 'Taiwan',
    imageUrl: 'https://example.test/cover.jpg',
    days: [],
    sections: [{ type: 'geolocation', content: { points: [{ coordinates: [121.5, 25] }] } }],
  } as unknown as TripWithDays
}
function account(id: string) {
  localStorage.setItem('auth_user', JSON.stringify({ id }))
}

beforeEach(() => {
  setActivePinia(createPinia())
  cache = memoryCaches()
  fetchTrip = async () => ({ ...trip(), title: 'Updated' })
  notes = []
  documents = []
  media = []
  tileUrls = []
  fetched = []
  failedUrl = ''
  content = 'first'
  warnings.length = 0
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new MemoryStorage() })
  Object.defineProperty(globalThis, 'caches', { configurable: true, value: cache.api })
  globalThis.fetch = mock(async (input: string | Request | URL) => {
    const url = String(input)
    fetched.push(url)

    return new Response(content, { status: url === failedUrl ? 503 : 200 })
  }) as unknown as typeof fetch
  account('alice')
})

describe('offline downloads', () => {
  it('saves just the plan without Cache Storage or pretending optional content was downloaded', async () => {
    const store = useOfflineStore()
    await store.saveTripForOffline(trip(), planOnly)
    expect(fetched).toEqual([])
    expect(await caches.keys()).toEqual([])
    store.$reset()
    await store.initStorage()
    expect(store.getSavedTrip('trip').title).toBe('Taiwan')
    expect(store.savedTrips.trip.selectedExtras).toEqual(planOnly)
    expect(store.savedTrips.trip.notes).toBeUndefined()
    expect(store.savedTrips.trip.documents).toBeUndefined()
    expect(store.savedTrips.trip.media).toBeUndefined()
  })
  it('refreshes the plan from the server without fetching or dropping existing extras', async () => {
    const store = useOfflineStore()
    notes = [{ id: 'note', content: 'details' }] as TripNote[]
    documents = [{ id: 'doc', url: 'https://example.test/ticket.pdf' }] as TripDocumentResponse[]
    tileUrls = ['https://example.test/map/1']
    await store.saveTripForOffline(trip(), { includeMapTiles: true })
    const old = toRaw(store.savedTrips.trip)
    const oldCaches = await caches.keys()
    fetched = []
    await store.saveTripByIdForOffline('trip', planOnly)
    store.$reset()
    await store.initStorage()
    expect(fetched).toEqual([])
    expect(await caches.keys()).toEqual(oldCaches)
    expect(store.getSavedTrip('trip').title).toBe('Updated')
    expect(toRaw(store.savedTrips.trip)).toMatchObject({
      cacheName: old.cacheName,
      sizeBytes: old.sizeBytes,
      imageCount: old.imageCount,
      mapCoverage: old.mapCoverage,
      mapCacheName: old.mapCacheName,
      notes,
      documents,
    })
    expect(await findOfflineMediaResponse(documents[0].url)).not.toBeNull()
  })
  it('keeps a usable copy and its timestamp when an explicit refresh fails', async () => {
    const store = useOfflineStore()
    await store.saveTripForOffline(trip(), planOnly)
    const old = store.savedTrips.trip
    fetchTrip = async () => {
      throw new Error('No connection')
    }
    await store.saveTripByIdForOffline('trip', planOnly)
    expect(store.getDownloadStatus('trip').stage).toBe('error')
    expect(store.savedTrips.trip).toBe(old)
  })
  it('prevents a cancelled request from replacing a newer download', async () => {
    const store = useOfflineStore()
    const oldRequest = Promise.withResolvers<TripWithDays>()
    const started = Promise.withResolvers<void>()
    fetchTrip = () => {
      started.resolve()

      return oldRequest.promise
    }
    const oldDownload = store.saveTripByIdForOffline('trip', planOnly)
    await started.promise
    expect(store.isTripDownloading('trip')).toBe(true)
    store.cancelOfflineDownload('trip')
    await store.saveTripForOffline({ ...trip(), title: 'Newer' }, planOnly)
    oldRequest.resolve(trip())
    await oldDownload
    expect(store.getSavedTrip('trip').title).toBe('Newer')
    expect(store.getDownloadStatus('trip').stage).toBe('completed')
  })
  it('rejects an account switch during the initial trip request', async () => {
    const store = useOfflineStore()
    fetchTrip = async () => {
      account('bob')
      await store.initStorage()

      return trip()
    }
    await store.saveTripByIdForOffline('trip', planOnly)
    expect(store.sortedSavedTrips).toEqual([])
    expect(localStorage.getItem('offline-trips-data')).toBeNull()
  })
  it('downloads note attachments independently of general media', async () => {
    notes = [{ id: 'note', content: '![photo](https://example.test/note.jpg)', images: [{ sources: { small: 'https://example.test/small.jpg' } }] }] as unknown as TripNote[]
    const store = useOfflineStore()
    await store.saveTripForOffline(trip(), { includeMedia: false, includeNotes: true, includeDocuments: false })
    expect(fetched.sort()).toEqual(['https://example.test/note.jpg', 'https://example.test/small.jpg'])
    expect(store.getSavedTripNotes('trip')).toHaveLength(1)
  })
  it('downloads booking photos and gallery variants', async () => {
    const data = trip()
    data.sections = [{ type: 'bookings', content: { bookings: [{ type: 'hotel', data: { photos: ['https://example.test/hotel.jpg'] } }] } }] as unknown as TripWithDays['sections']
    media = [{ url: 'https://example.test/original.jpg', variants: { medium: 'https://example.test/medium.webp', thumbhash: 'not-a-url' } }] as TripMedia[]
    await useOfflineStore().saveTripForOffline(data, { includeNotes: false, includeDocuments: false })
    expect(fetched).toContain('https://example.test/hotel.jpg')
    expect(fetched).toContain('https://example.test/medium.webp')
    expect(fetched).not.toContain('not-a-url')
  })
  it('keeps same-origin relative files when pruning absolute Cache Storage keys', async () => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, 'location')
    Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL('https://example.test/trip/trip') })

    try {
      await useOfflineStore().saveTripForOffline({ ...trip(), imageUrl: 'covers/photo.jpg' })
      expect(await (await findOfflineMediaResponse('covers/photo.jpg'))?.text()).toBe('first')
    }
    finally {
      if (previous)
        Object.defineProperty(globalThis, 'location', previous)
      else
        Reflect.deleteProperty(globalThis, 'location')
    }
  })
  it('refreshes files at the same URL and removes the replaced cache', async () => {
    const store = useOfflineStore()
    await store.saveTripForOffline(trip())
    const first = store.savedTrips.trip.cacheName!
    content = 'second'
    await store.saveTripForOffline(trip())
    expect(await (await findOfflineMediaResponse(trip().imageUrl!))?.text()).toBe('second')
    expect(cache.data.has(first)).toBe(false)
    expect(fetched.filter(url => url === trip().imageUrl)).toHaveLength(2)
  })
  it('retains a previously selected category when refreshing another category', async () => {
    const store = useOfflineStore()
    await store.saveTripForOffline(trip())
    await store.saveTripForOffline(trip(), { includeMedia: false, includeNotes: true, includeDocuments: false })
    expect(await findOfflineMediaResponse(trip().imageUrl!)).not.toBeNull()
  })
  it('does not resurrect a removed copy while the persistent delete is pending', async () => {
    const store = useOfflineStore()
    await store.saveTripForOffline(trip(), planOnly)
    const old = store.savedTrips.trip
    const removed = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const remove = offlineStorageService.removeTrip.bind(offlineStorageService)
    const spy = spyOn(offlineStorageService, 'removeTrip').mockImplementation(async (...args) => {
      await remove(...args)
      removed.resolve()
      await release.promise
    })
    const deleting = store.removeOfflineTrip('trip')

    try {
      await removed.promise
      await store.refreshSavedPlan(old, { ...trip(), title: 'Updated' })
      await store.saveTripByIdForOffline('trip', planOnly)
    }
    finally {
      release.resolve()
      await deleting
      spy.mockRestore()
    }

    store.$reset()
    await store.initStorage()
    expect(store.isTripCached('trip')).toBe(false)
  })
  it('deletes all files of one copy without deleting another trip', async () => {
    const store = useOfflineStore()
    await store.saveTripForOffline(trip())
    await store.saveTripForOffline({ ...trip(), id: 'other' })
    const removed = store.savedTrips.trip.cacheName!
    const retained = store.savedTrips.other.cacheName!
    await store.removeOfflineTrip('trip')
    expect(cache.data.has(removed)).toBe(false)
    expect(cache.data.has(retained)).toBe(true)
    store.$reset()
    await store.initStorage()
    expect(store.isTripCached('trip')).toBe(false)
  })
  it('isolates snapshots and cached private files between accounts', async () => {
    const store = useOfflineStore()
    await store.saveTripForOffline(trip())
    account('bob')
    await store.initStorage()
    expect(store.sortedSavedTrips).toEqual([])
    expect(await findOfflineMediaResponse(trip().imageUrl!)).toBeNull()
    account('alice')
    await store.initStorage()
    expect(store.isTripCached('trip')).toBe(true)
    expect(await findOfflineMediaResponse(trip().imageUrl!)).not.toBeNull()
  })
  it('removes deleted note/document files when the server returns empty lists', async () => {
    notes = [{ id: 'note', content: '![photo](https://example.test/removed.jpg)' }] as unknown as TripNote[]
    documents = [{ id: 'doc', url: 'https://example.test/removed.pdf' }] as TripDocumentResponse[]
    const store = useOfflineStore()
    await store.saveTripForOffline(trip())
    expect(await findOfflineMediaResponse('https://example.test/removed.jpg')).not.toBeNull()
    notes = []
    documents = []
    await store.saveTripForOffline(trip())
    expect(store.getSavedTripNotes('trip')).toEqual([])
    expect(store.getSavedTripDocuments('trip')).toEqual([])
    expect(await findOfflineMediaResponse('https://example.test/removed.jpg')).toBeNull()
    expect(await findOfflineMediaResponse('https://example.test/removed.pdf')).toBeNull()
  })
  it('discards an in-flight download when the account changes', async () => {
    const started = Promise.withResolvers<void>()
    const response = Promise.withResolvers<Response>()
    globalThis.fetch = mock(() => {
      started.resolve()

      return response.promise
    }) as unknown as typeof fetch
    const store = useOfflineStore()
    const saving = store.saveTripForOffline(trip())
    await started.promise
    account('bob')
    await store.initStorage()
    response.resolve(new Response('private content'))
    await saving
    expect(store.sortedSavedTrips).toEqual([])
    expect(await caches.keys()).toEqual([])
    account('alice')
    await store.initStorage()
    expect(store.isTripCached('trip')).toBe(false)
  })
  it('retries missing map tiles without refreshing files or retaining stale failure warnings', async () => {
    const store = useOfflineStore()
    tileUrls = ['https://example.test/map/1', 'https://example.test/map/2']
    failedUrl = tileUrls[1]
    await store.saveTripForOffline(trip(), { includeMapTiles: true })
    expect(store.savedTrips.trip.mapPending).toBe(true)
    failedUrl = ''
    fetched = []
    await store.saveTripByIdForOffline('trip', { ...planOnly, includeMapTiles: true })
    expect(fetched).toEqual([tileUrls[1]])
    expect(store.savedTrips.trip.unavailableCount).toBe(0)
    expect(store.savedTrips.trip.mapPending).toBe(false)
    expect(store.savedTrips.trip.includesTiles).toBe(true)
  })
  it('marks map ready only when every planned resource succeeds', async () => {
    tileUrls = ['https://example.test/map/0', 'https://example.test/map/1']
    failedUrl = tileUrls[1]
    const store = useOfflineStore()
    await store.saveTripForOffline(trip(), { includeMapTiles: true })
    expect(store.savedTrips.trip.includesTiles).toBe(false)
    expect(warnings).toHaveLength(1)
    failedUrl = ''
    await store.saveTripForOffline(trip(), { includeMapTiles: true })
    expect(store.savedTrips.trip.includesTiles).toBe(true)
  })
})
