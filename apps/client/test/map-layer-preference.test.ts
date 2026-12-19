import { afterEach, expect, test } from 'bun:test'
import { parseTileSource, tileSourceStorageKey } from '../src/renderer/shared/lib/map-layer-preference'
import { getOfflineMapStyle } from '../src/renderer/shared/lib/offline-map-options'
import { MemoryStorage } from './helpers/offline-browser'

const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')

afterEach(() => {
  if (previous)
    Object.defineProperty(globalThis, 'localStorage', previous)
  else
    Reflect.deleteProperty(globalThis, 'localStorage')
})

test('offline maps read both VueUse and legacy JSON preferences', () => {
  const storage = new MemoryStorage()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })

  for (const id of ['osm', 'maptilerOutdoor', 'satellite', 'custom', 'maptilerStreets'] as const) {
    for (const stored of [id, JSON.stringify(id)]) {
      storage.setItem(tileSourceStorageKey, stored)
      expect(getOfflineMapStyle()).toBe(id)
      expect(parseTileSource(stored)).toBe(id)
    }
  }
})

test('missing or unknown layers fall back to streets', () => {
  for (const value of [null, '', 'configure_custom', 'toString', '"broken'])
    expect(parseTileSource(value)).toBe('maptilerStreets')
})
