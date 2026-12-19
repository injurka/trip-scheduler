import { afterEach, expect, test } from 'bun:test'
import { createPinia } from 'pinia'
import { personalTileId, readTilePreferences, resolveTilePresets, TILE_PRESETS, tilePreferencesKey } from '../src/renderer/shared/lib/maps/tile-presets'
import { useAppSettingsStore } from '../src/renderer/shared/store/app-settings.store'
import { MemoryStorage } from './helpers/offline-browser'

const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')

afterEach(() => {
  if (previous)
    Object.defineProperty(globalThis, 'localStorage', previous)
  else
    Reflect.deleteProperty(globalThis, 'localStorage')
})

function createSettings() {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new MemoryStorage() })

  return useAppSettingsStore(createPinia())
}

test('legacy URLs keep the existing name and map to either the catalog or personal tiles', () => {
  const storage = new MemoryStorage()
  const voyager = TILE_PRESETS.find(item => item.id === 'carto-voyager')!

  storage.setItem('app-settings-custom-tile-url', JSON.stringify(voyager.url))
  storage.setItem('app-settings-custom-tile-name', 'Туризм')
  const known = readTilePreferences(storage)
  expect(known.selectedId).toBe(voyager.id)
  expect(resolveTilePresets(known).find(item => item.id === voyager.id)?.name).toBe('Туризм')

  storage.setItem('app-settings-custom-tile-url', 'https://example.test/style.json')
  const personal = readTilePreferences(storage)
  expect(personal.selectedId).toBe(personalTileId)
  expect(personal.overrides[personalTileId]).toEqual({ name: 'Туризм', url: 'https://example.test/style.json' })
})

test('switching layers retains independent URLs and names, even with identical URLs', () => {
  const store = createSettings()
  const url = 'https://example.test/{z}/{x}/{y}.png'
  store.saveTileSettings('carto-voyager', { name: 'Первый', url })
  store.saveTileSettings('esri-topo', { name: 'Второй', url })
  store.applyTilePreset('carto-voyager')
  expect(store.customTileName).toBe('Первый')
  store.$patch({ activeTileSource: 'osm' })
  store.applyTilePreset('esri-topo')
  expect(store.activeTileSource).toBe('custom')
  expect(store.customTileName).toBe('Второй')
  store.saveTileSettings('esri-topo')
  expect(store.customTileUrl).not.toBe(url)
  store.applyTilePreset('carto-voyager')
  expect(store.customTileUrl).toBe(url)
  expect(store.customTileName).toBe('Первый')
})

test('an empty personal source cannot be applied and clearing it leaves other layers intact', () => {
  const store = createSettings()
  store.$patch({ activeTileSource: 'osm' })
  store.applyTilePreset(personalTileId)
  expect(store.activeTileSource).toBe('osm')
  store.saveTileSettings(personalTileId, { name: 'Моя карта', url: 'https://example.test/style.json' })
  store.applyTilePreset(personalTileId)
  expect(store.activeTileSource).toBe('custom')
  store.saveTileSettings(personalTileId)
  expect(store.activeTileSource).toBe('maptilerStreets')
  expect(store.customTileUrl).toBe('')
})

test('stored preferences supersede legacy values and malformed records fall back safely', () => {
  const storage = new MemoryStorage()
  storage.setItem('app-settings-custom-tile-url', 'https://example.test/old.json')
  storage.setItem(tilePreferencesKey, JSON.stringify({ selectedId: 'carto-dark', overrides: {} }))
  expect(readTilePreferences(storage).selectedId).toBe('carto-dark')

  for (const raw of ['{', 'null', '{"selectedId":"unknown","overrides":{}}']) {
    storage.setItem(tilePreferencesKey, raw)
    expect(readTilePreferences(storage)).toEqual({ selectedId: personalTileId, overrides: {} })
  }
})
