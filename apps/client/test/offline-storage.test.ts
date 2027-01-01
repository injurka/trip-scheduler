import type { OfflineTripEntry } from '../src/shared/store/offline.store'
import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { reactive } from 'vue'
import { OfflineStorageService } from '../src/shared/services/offline/offline-storage.service'
import { MemoryStorage } from './helpers/offline-browser'

function entry(account: string): OfflineTripEntry {
  return { id: 'same-trip', downloadedByUserId: account, data: { id: 'same-trip', userId: 'owner' }, title: account } as OfflineTripEntry
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new MemoryStorage() })
})

describe('offline IndexedDB snapshots', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
  afterEach(() => {
    if (original)
      Object.defineProperty(globalThis, 'indexedDB', original)
    else
      Reflect.deleteProperty(globalThis, 'indexedDB')
  })
  it('persists nested reactive options and retained metadata as a detached snapshot', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: new IDBFactory() })
    const areaIds = reactive(['day-1'])
    const service = new OfflineStorageService()
    await service.saveTrip({ ...entry('alice'), mapOptions: { areaIds }, notes: reactive([]) })
    areaIds.push('day-2')
    const saved = (await new OfflineStorageService().loadAllTrips('alice'))['same-trip']
    expect(saved.mapOptions?.areaIds).toEqual(['day-1'])
    expect(saved.notes).toEqual([])
  })
  it('reads only the current account and unscoped legacy payloads at startup', async () => {
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: new IDBFactory() })
    const service = new OfflineStorageService()
    await service.saveTrip(entry('alice'))
    await service.saveTrip(entry('bob'))
    await service.saveTrip({ ...entry('alice'), downloadedByUserId: undefined, data: { ...entry('alice').data, userId: 'alice', id: 'legacy' } })
    const read = spyOn(IDBObjectStore.prototype, 'get')

    try {
      const saved = await service.loadAllTrips('alice')
      expect(Object.keys(saved).sort()).toEqual(['legacy', 'same-trip'])
      expect(read.mock.calls.map(([id]) => id).sort()).toEqual(['alice:same-trip', 'legacy'])
    }
    finally {
      read.mockRestore()
    }
  })
  it('migrates scoped fallback copies without breaking deletion or account isolation', async () => {
    const fallback = new OfflineStorageService()
    await fallback.saveTrip(entry('alice'))
    await fallback.saveTrip(entry('bob'))
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: new IDBFactory() })
    const service = new OfflineStorageService()
    expect((await service.loadAllTrips('alice'))['same-trip'].title).toBe('alice')
    expect(localStorage.getItem('offline-trips-data')).toBeNull()
    await service.removeTrip('same-trip', 'alice')
    const reopened = new OfflineStorageService()
    expect(await reopened.loadAllTrips('alice')).toEqual({})
    expect((await reopened.loadAllTrips('bob'))['same-trip'].title).toBe('bob')
  })
})

describe('offline persistent storage fallback', () => {
  it('keeps localStorage across repeated reads when IndexedDB is unavailable', async () => {
    const service = new OfflineStorageService()
    await service.saveTrip(entry('alice'))
    expect((await service.loadAllTrips('alice'))['same-trip'].title).toBe('alice')
    expect((await service.loadAllTrips('alice'))['same-trip'].title).toBe('alice')
    expect(localStorage.getItem('offline-trips-data')).not.toBeNull()
  })
  it('does not delete another account legacy copy when removing a scoped copy', async () => {
    const legacy = { ...entry('alice'), downloadedByUserId: undefined, data: { id: 'same-trip', userId: 'alice' } }
    localStorage.setItem('offline-trips-data', JSON.stringify({ 'same-trip': legacy }))
    const service = new OfflineStorageService()
    await service.saveTrip(entry('bob'))
    await service.removeTrip('same-trip', 'bob')
    expect((await service.loadAllTrips('alice'))['same-trip'].title).toBe('alice')
    expect(await service.loadAllTrips('bob')).toEqual({})
  })
  it('stores separate copies of the same trip for different downloaders', async () => {
    const service = new OfflineStorageService()
    await service.saveTrip(entry('alice'))
    await service.saveTrip(entry('bob'))
    expect((await service.loadAllTrips('alice'))['same-trip'].title).toBe('alice')
    expect((await service.loadAllTrips('bob'))['same-trip'].title).toBe('bob')
    expect(await service.loadAllTrips(null)).toEqual({})
    await service.removeTrip('same-trip', 'alice')
    expect(await service.loadAllTrips('alice')).toEqual({})
    expect((await service.loadAllTrips('bob'))['same-trip'].title).toBe('bob')
  })
})
