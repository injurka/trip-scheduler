import type { TripDocumentResponse, TripNote } from '../src/shared/services/api/model/types'
import type { Memory } from '../src/shared/types/models/memory'
import type { TripMedia, TripWithDays } from '../src/shared/types/models/trip'
import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test'
import { createPinia, setActivePinia } from 'pinia'
import { toRaw } from 'vue'
import { offlineStorageService } from '../src/shared/services/offline/offline-storage.service'
import { memoryCaches, MemoryStorage } from './helpers/offline-browser'

const planOnly = { includeMedia: false, includeNotes: false, includeDocuments: false, includeMapTiles: false }
let fetchTrip: () => Promise<TripWithDays>
let notes: TripNote[] = []
let documents: TripDocumentResponse[] = []
let loadDocuments: () => Promise<TripDocumentResponse[]>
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
mock.module('~/shared/services/trpc/trip-session', () => ({ withTripSessionRetry: (load: () => Promise<unknown>) => load() }))
mock.module('~/shared/services/trpc/trpc.service', () => ({
  trpc: {
    trip: { getByIdWithDays: { query: () => fetchTrip() } },
    note: { getByTripId: { query: async () => notes } },
    memory: { getByTripId: { query: async () => [] } },
    image: { listDocuments: { query: () => loadDocuments() }, listByTrip: { query: async () => media } },
  },
}))
mock.module('~/shared/lib/map-styles-sources', () => ({
  getEffectiveMapTilerKey: () => '',
  getMapStyle: () => '',
}))
const planner = await import('../src/shared/lib/offline-map')
let restorePlan: () => void
afterEach(() => restorePlan())
const { useOfflineStore } = await import('../src/shared/store/offline.store')
const { galleryFileUrls } = await import('../src/components/04.features/trip-info/trip-memories/composables/use-image-cacher')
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
  const plan = spyOn(planner, 'planOfflineMap').mockImplementation(async () => tileUrls)
  restorePlan = () => plan.mockRestore()
  setActivePinia(createPinia())
  cache = memoryCaches()
  fetchTrip = async () => ({ ...trip(), title: 'Updated' })
  notes = []
  documents = []
  loadDocuments = async () => documents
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
  it('persists a plan even before the first list of tickets returns', async () => {
    const store = useOfflineStore()
    const started = Promise.withResolvers<void>()
    const gate = Promise.withResolvers<TripDocumentResponse[]>()
    loadDocuments = () => {
      started.resolve()

      return gate.promise
    }
    const saving = store.saveTripForOffline(trip(), { ...planOnly, includeDocuments: true })
    await started.promise
    const snapshot = (await offlineStorageService.loadAllTrips('alice')).trip
    expect(snapshot.data.title).toBe('Taiwan')
    expect(snapshot.pendingMetadata).toEqual(['documents'])
    expect(store.getDownloadStatus('trip').statusText).toContain('План сохранён')
    store.cancelOfflineDownload('trip')
    gate.resolve([])
    await saving
    expect(store.isTripCached('trip')).toBe(true)
    await store.resumeOfflineDownload('trip')
    expect(store.savedTrips.trip.unavailableCount).toBe(0)
  })
  it('recovers written files after a cold restart and resumes just the missing ticket', async () => {
    const store = useOfflineStore()
    documents = [{ url: 'https://example.test/a.pdf' }, { url: 'https://example.test/b.pdf' }] as TripDocumentResponse[]
    const stalled = Promise.withResolvers<Response>()
    const originalFetch = globalThis.fetch
    globalThis.fetch = mock((url: string) => url === documents[1].url ? stalled.promise : originalFetch(url)) as unknown as typeof fetch
    const saving = store.saveTripForOffline(trip(), { ...planOnly, includeDocuments: true })
    await new Promise<void>((resolve, reject) => {
      const start = Date.now()
      function check() {
        if (store.getDownloadStatus('trip')?.loaded === 1)
          resolve()
        else if (Date.now() - start > 1000)
          reject(new Error('First file failed to persist'))
        else
          setTimeout(check, 1)
      }
      check()
    })
    store.cancelOfflineDownload('trip')

    try {
      const reopened = useOfflineStore(createPinia())
      await reopened.initStorage()
      await reopened.verifyOfflineFiles()
      expect(toRaw(reopened.savedTrips.trip)).toMatchObject({ imageCount: 1, unavailableCount: 1, sizeBytes: 5, documents })
      expect(await (await findOfflineMediaResponse(documents[0].url))?.text()).toBe('first')
      expect(await findOfflineMediaResponse(documents[1].url)).toBeNull()
      globalThis.fetch = originalFetch
      fetched = []
      await reopened.resumeOfflineDownload('trip')
      expect(fetched).toEqual([documents[1].url])
      expect(toRaw(reopened.savedTrips.trip)).toMatchObject({ imageCount: 2, unavailableCount: 0, sizeBytes: 10 })
      expect(await caches.keys()).toHaveLength(1)
      await reopened.removeOfflineTrip('trip')
      expect(await caches.keys()).toEqual([])
    }
    finally {
      globalThis.fetch = originalFetch
      stalled.resolve(new Response('stale', { status: 503 }))
      await saving
    }
  })
  it('retains file counts, bytes and warnings across selective updates and retries only missing resources', async () => {
    const store = useOfflineStore()
    documents = [{ url: 'https://example.test/a.pdf' }, { url: 'https://example.test/b.pdf' }] as TripDocumentResponse[]
    failedUrl = documents[1].url
    tileUrls = ['https://example.test/map/1']
    await store.saveTripForOffline(trip(), { ...planOnly, includeDocuments: true, includeMapTiles: true })
    const oldCache = store.savedTrips.trip.cacheName
    expect(toRaw(store.savedTrips.trip)).toMatchObject({ imageCount: 1, unavailableCount: 1, sizeBytes: 10, mapBytes: 5 })
    fetched = []
    await store.saveTripByIdForOffline('trip', { ...planOnly, includeNotes: true })
    expect(fetched).toEqual([])
    expect(toRaw(store.savedTrips.trip)).toMatchObject({ imageCount: 1, unavailableCount: 1, sizeBytes: 10, cacheName: oldCache })
    expect(store.getDownloadStatus('trip')).toMatchObject({ loaded: 1, total: 2 })
    expect(warnings).toHaveLength(2)
    failedUrl = ''
    await store.saveTripByIdForOffline('trip', { ...planOnly, includeDocuments: true })
    expect(fetched).toEqual([documents[1].url])
    expect(toRaw(store.savedTrips.trip)).toMatchObject({ imageCount: 2, unavailableCount: 0, sizeBytes: 15, cacheName: oldCache })
    expect(warnings).toHaveLength(2)
  })
  it('retains stale metadata and its warning until the affected category succeeds', async () => {
    const store = useOfflineStore()
    documents = [{ url: 'https://example.test/ticket.pdf' }] as TripDocumentResponse[]
    await store.saveTripForOffline(trip(), { ...planOnly, includeDocuments: true })
    const saved = store.savedTrips.trip.extrasSyncedAt?.documents
    loadDocuments = async () => {
      throw new Error('Timeout')
    }
    await store.saveTripForOffline(trip(), { ...planOnly, includeDocuments: true })
    await store.saveTripForOffline(trip(), { ...planOnly, includeNotes: true })
    expect(toRaw(store.savedTrips.trip)).toMatchObject({ documents, imageCount: 1, unavailableCount: 1, pendingMetadata: ['documents'] })
    expect(store.savedTrips.trip.extrasSyncedAt?.documents).toBe(saved)
    loadDocuments = async () => []
    await store.resumeOfflineDownload('trip')
    expect(toRaw(store.savedTrips.trip)).toMatchObject({ documents: [], imageCount: 0, unavailableCount: 0, pendingMetadata: [] })
    expect(await findOfflineMediaResponse(documents[0].url)).toBeNull()
  })
  it('keeps the previous bytes when a same-URL refresh fails and retries the stale file', async () => {
    const store = useOfflineStore()
    await store.saveTripForOffline(trip())
    failedUrl = trip().imageUrl!
    await store.saveTripForOffline(trip())
    expect(toRaw(store.savedTrips.trip)).toMatchObject({ unavailableCount: 1, imageCount: 1, sizeBytes: 5 })
    expect(await (await findOfflineMediaResponse(trip().imageUrl!))?.text()).toBe('first')
    failedUrl = ''
    content = 'second'
    await store.resumeOfflineDownload('trip')
    expect(toRaw(store.savedTrips.trip)).toMatchObject({ unavailableCount: 0, imageCount: 1, sizeBytes: 6 })
  })
  it('keeps the complete original copy and removes a staged refresh on quota failure', async () => {
    const store = useOfflineStore()
    await store.saveTripForOffline(trip())
    const original = store.savedTrips.trip
    const open = cache.api.open.bind(cache.api)
    cache.api.open = async (name) => {
      const saved = await open(name)

      if (name !== original.cacheName) {
        saved.put = async () => {
          throw new DOMException('Storage full', 'QuotaExceededError')
        }
      }

      return saved
    }
    content = 'new'
    await store.saveTripForOffline({ ...trip(), title: 'Changed' })
    expect(store.getDownloadStatus('trip').stage).toBe('error')
    expect(store.getDownloadStatus('trip').statusText).toContain('места')
    expect(store.savedTrips.trip).toBe(original)
    expect(await caches.keys()).toEqual([original.cacheName!])
    expect(await (await findOfflineMediaResponse(trip().imageUrl!))?.text()).toBe('first')
    expect((await offlineStorageService.loadAllTrips('alice')).trip.title).toBe('Taiwan')
  })
  it('discards a cancelled refresh without replacing the previous package', async () => {
    const store = useOfflineStore()
    await store.saveTripForOffline(trip())
    const original = store.savedTrips.trip
    const started = Promise.withResolvers<void>()
    const response = Promise.withResolvers<Response>()
    globalThis.fetch = mock(() => {
      started.resolve()

      return response.promise
    }) as unknown as typeof fetch
    const saving = store.saveTripForOffline({ ...trip(), title: 'Cancelled' })
    await started.promise
    store.cancelOfflineDownload('trip')
    response.resolve(new Response('cancelled'))
    await saving
    expect(store.savedTrips.trip).toBe(original)
    expect(await caches.keys()).toEqual([original.cacheName!])
    expect(await (await findOfflineMediaResponse(trip().imageUrl!))?.text()).toBe('first')
  })
  it('retains a reissued ticket until the new file succeeds, even after a list refresh', async () => {
    const store = useOfflineStore()
    const old = { id: 'ticket', url: 'https://example.test/old.pdf' } as TripDocumentResponse
    const latest = { ...old, url: 'https://example.test/latest.pdf' }
    documents = [old]
    await store.saveTripForOffline(trip(), { ...planOnly, includeDocuments: true })
    documents = [latest]
    await store.syncSavedMetadata('trip', { documents })
    expect(store.savedTrips.trip.documents?.[0].url).toBe(old.url)
    expect(store.savedTrips.trip.unavailableCount).toBe(1)
    failedUrl = latest.url
    await store.resumeOfflineDownload('trip')
    store.$reset()
    await store.initStorage()
    expect(store.savedTrips.trip.documents?.[0].url).toBe(old.url)
    expect(await (await findOfflineMediaResponse(old.url))?.text()).toBe('first')
    expect(store.savedTrips.trip.unavailableCount).toBe(1)
    failedUrl = ''
    content = 'updated'
    fetched = []
    await store.resumeOfflineDownload('trip')
    expect(fetched).toEqual([latest.url])
    expect(store.savedTrips.trip.documents?.[0].url).toBe(latest.url)
    expect(store.savedTrips.trip.unavailableCount).toBe(0)
    expect(await findOfflineMediaResponse(old.url)).toBeNull()
    expect(await (await findOfflineMediaResponse(latest.url))?.text()).toBe('updated')
  })
  it('does not count an empty or partial response as an available file', async () => {
    const store = useOfflineStore()
    documents = [{ url: 'https://example.test/empty.pdf' }, { url: 'https://example.test/partial.pdf' }] as TripDocumentResponse[]
    globalThis.fetch = mock(async (url: string) => url === documents[0].url
      ? new Response('')
      : new Response('part', { status: 206 })) as unknown as typeof fetch
    await store.saveTripForOffline(trip(), { ...planOnly, includeDocuments: true })
    expect(toRaw(store.savedTrips.trip)).toMatchObject({ imageCount: 0, unavailableCount: 2, sizeBytes: 0 })
  })
  it('keeps a ticket when a replacement at a new URL is interrupted', async () => {
    const store = useOfflineStore()
    const old = { id: 'ticket', url: 'https://example.test/old.pdf' } as TripDocumentResponse
    documents = [old]
    await store.saveTripForOffline(trip(), { ...planOnly, includeDocuments: true })
    documents = [{ ...old, url: 'https://example.test/latest.pdf' }]
    const started = Promise.withResolvers<void>()
    const gate = Promise.withResolvers<Response>()
    globalThis.fetch = mock(() => {
      started.resolve()

      return gate.promise
    }) as unknown as typeof fetch
    const saving = store.saveTripForOffline(trip(), { ...planOnly, includeDocuments: true })
    await started.promise
    store.cancelOfflineDownload('trip')
    gate.resolve(new Response('cancelled'))
    await saving
    store.$reset()
    await store.initStorage()
    expect(store.savedTrips.trip.documents?.[0].url).toBe(old.url)
    expect(await (await findOfflineMediaResponse(old.url))?.text()).toBe('first')
    expect(await caches.keys()).toEqual([store.savedTrips.trip.cacheName!])
  })
  it('tracks a gallery page across restarts and excludes videos, credentials and failed photos', async () => {
    const store = useOfflineStore()
    const a = 'https://example.test/memories/small.jpg'
    const b = 'https://example.test/memories/b.jpg'
    const urls = galleryFileUrls([
      { url: 'https://example.test/memories/a.jpg', variants: { small: `${a}?token=secret` } },
      { url: a },
      { url: b },
      { url: 'https://example.test/movie.mp4?token=test' },
      { url: 'https://example.test/stream', mediaType: 'video' },
      { url: 'trip-scheduler-vault://local/photo' },
    ], 'small')
    expect(urls).toEqual([a, b])
    const memories = [{ id: 'photo', tripId: 'trip', comment: '景色' }] as Memory[]
    failedUrl = b
    await store.saveTripForOffline(trip(), planOnly, { gallery: { urls, memories } })
    expect(fetched).toEqual([a, b])
    expect(store.getDownloadStatus('trip')).toMatchObject({ total: 2, loaded: 1, incomplete: true })
    store.$reset()
    await store.initStorage()
    expect(toRaw(store.savedTrips.trip)).toMatchObject({ memories, imageCount: 1, unavailableCount: 1 })
    expect(JSON.stringify(store.savedTrips.trip)).not.toContain('secret')
    expect(await (await findOfflineMediaResponse(`${a}?token=renewed`))?.text()).toBe('first')
    failedUrl = ''
    fetched = []
    await store.resumeOfflineDownload('trip')
    expect(fetched).toEqual([b])
    expect(store.savedTrips.trip.imageCount).toBe(2)
    await store.removeOfflineTrip('trip')
    expect(await findOfflineMediaResponse(a)).toBeNull()
  })
  it('merges concurrent list and plan responses, preserving choices without automatic file transfers', async () => {
    const store = useOfflineStore()
    await store.saveTripForOffline(trip(), planOnly)
    const ticket = { url: 'https://example.test/added.pdf' } as TripDocumentResponse
    await store.syncSavedMetadata('trip', { documents: [ticket] })
    expect(store.savedTrips.trip.documents).toBeUndefined()
    await store.saveTripForOffline(trip(), { ...planOnly, includeNotes: true, includeDocuments: true })
    const old = store.savedTrips.trip
    await Promise.all([
      store.syncSavedMetadata('trip', { documents: [ticket] }),
      store.refreshSavedPlan(old, { ...trip(), title: 'New plan' }),
      store.syncSavedMetadata('trip', { notes: [{ id: 'note', content: 'Changed' } as TripNote] }),
    ])
    store.$reset()
    await store.initStorage()
    expect(store.savedTrips.trip.data.title).toBe('New plan')
    expect(store.savedTrips.trip.notes?.[0].content).toBe('Changed')
    expect(store.savedTrips.trip.documents?.[0].url).toBe(ticket.url)
    expect(store.savedTrips.trip.unavailableCount).toBe(1)
    expect(fetched).toEqual([])
    documents = [ticket]
    await store.resumeOfflineDownload('trip')
    expect(fetched).toEqual([ticket.url])
    expect(store.savedTrips.trip.unavailableCount).toBe(0)
    await store.syncSavedMetadata('trip', { documents: [] })
    expect(await findOfflineMediaResponse(ticket.url)).toBeNull()
    expect(store.savedTrips.trip.sizeBytes).toBe(0)
  })
  it('finds new booking attachments in a refreshed route and downloads only opted-in categories on demand', async () => {
    const store = useOfflineStore()
    await store.saveTripForOffline(trip(), { ...planOnly, includeDocuments: true })
    const ticketUrl = 'https://example.test/booking.pdf'
    const photos = ['https://example.test/room.jpg']
    const next = trip()
    next.sections = [{ type: 'bookings', content: { bookings: [{ data: { ticketUrl, photos } }] } }] as unknown as TripWithDays['sections']
    await store.refreshSavedPlan(store.savedTrips.trip, next)
    expect(fetched).toEqual([])
    expect(store.savedTrips.trip.unavailableCount).toBe(1)
    expect(store.savedTrips.trip.files?.documents).toEqual([ticketUrl])
    expect(store.savedTrips.trip.files?.media).toEqual([])
    fetchTrip = async () => next
    await store.resumeOfflineDownload('trip')
    expect(fetched).toEqual([ticketUrl])
    expect(store.savedTrips.trip.unavailableCount).toBe(0)
  })
  it('detects evicted file and map caches without removing the saved plan', async () => {
    const store = useOfflineStore()
    tileUrls = ['https://example.test/map/1']
    await store.saveTripForOffline(trip(), { includeMapTiles: true })

    for (const name of await caches.keys())
      await caches.delete(name)

    await store.verifyOfflineFiles()
    expect(toRaw(store.savedTrips.trip)).toMatchObject({
      imageCount: 0,
      sizeBytes: 0,
      unavailableCount: 1,
      mapPending: true,
      includesTiles: false,
      title: 'Taiwan',
    })
    await store.resumeOfflineDownload('trip')
    expect(store.savedTrips.trip.includesTiles).toBe(true)
    expect(store.savedTrips.trip.unavailableCount).toBe(0)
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
      expect(await (await findOfflineMediaResponse('/image/covers/photo.jpg'))?.text()).toBe('first')
      const urls = galleryFileUrls([{ url: '/image/photos/page.jpg?token=private' }], 'original')
      await useOfflineStore().saveTripForOffline(trip(), planOnly, { gallery: { urls, memories: [] } })
      expect(fetched).toEqual(['/image/covers/photo.jpg', '/image/photos/page.jpg'])
      expect(await (await findOfflineMediaResponse('photos/page.jpg'))?.text()).toBe('first')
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
  it('keeps the checkpoint private and discards a file response after an account change', async () => {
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
    expect(await findOfflineMediaResponse(trip().imageUrl!)).toBeNull()
    account('alice')
    await store.initStorage()
    expect(store.getSavedTrip('trip').title).toBe('Taiwan')
    expect(store.savedTrips.trip.unavailableCount).toBe(1)
    expect(await findOfflineMediaResponse(trip().imageUrl!)).toBeNull()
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
  it('invalidates old map coverage on a changed plan but preserves matching checkpoints and cached tiles', async () => {
    tileUrls = ['https://example.test/map/berlin']
    const store = useOfflineStore()
    await store.saveTripForOffline(trip(), { ...planOnly, includeMapTiles: true })
    const entry = store.savedTrips.trip
    await store.refreshSavedPlan(entry, { ...trip(), title: 'Updated title' })
    expect(store.savedTrips.trip.includesTiles).toBe(true)
    const moved = trip()
    moved.sections = [{ type: 'geolocation', content: { points: [{ coordinates: [2.35, 48.85] }] } }] as unknown as TripWithDays['sections']
    await store.refreshSavedPlan(store.savedTrips.trip, moved)
    expect(store.savedTrips.trip.mapCoverage).toEqual([])
    expect(store.savedTrips.trip.includesTiles).toBe(false)
    expect(store.savedTrips.trip.mapPending).toBe(true)
    expect(await findOfflineMediaResponse(tileUrls[0])).not.toBeNull()
  })
  it('stops offering a deleted area even if another unselected area still exists', async () => {
    const store = useOfflineStore()
    const day = { id: 'day', activities: [{ sections: trip().sections }] } as unknown as TripWithDays['days'][number]
    const plan = { ...trip(), days: [day] }
    tileUrls = ['https://example.test/map/1']
    await store.saveTripForOffline(plan, { ...planOnly, includeMapTiles: true, map: { areaIds: ['common'] } })
    expect(store.savedTrips.trip.includesTiles).toBe(true)
    await store.refreshSavedPlan(store.savedTrips.trip, { ...plan, sections: [] })
    await caches.delete(store.savedTrips.trip.mapCacheName!)
    await store.verifyOfflineFiles()
    expect(toRaw(store.savedTrips.trip)).toMatchObject({ includesTiles: false, mapPending: false, mapCoverage: [] })
  })
  it('preserves higher zoom coverage and checks the selected source and terrain on restart', async () => {
    const store = useOfflineStore()
    tileUrls = ['https://example.test/map/1']
    await store.saveTripForOffline(trip(), { ...planOnly, includeMapTiles: true, map: { maxZoom: 15 } })
    await store.saveTripForOffline(trip(), { ...planOnly, includeMapTiles: true, map: { maxZoom: 10 } })
    expect(store.savedTrips.trip.mapCoverage?.[0].maxZoom).toBe(15)
    const saved = toRaw(store.savedTrips.trip)

    for (const patch of [{ terrain: true }, { style: 'osm' as const }]) {
      await offlineStorageService.saveTrip({ ...saved, mapOptions: { ...saved.mapOptions, ...patch } })
      store.$reset()
      await store.initStorage()
      expect(store.savedTrips.trip.mapPending).toBe(true)
      expect(store.savedTrips.trip.includesTiles).toBe(false)
    }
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
