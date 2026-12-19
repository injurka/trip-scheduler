import type { TileSourceId } from '../lib/map-styles-sources'
import { useStorage } from '@vueuse/core'
import { defineStore } from 'pinia'
import { parseTileSource, tileSourceStorageKey } from '../lib/map-layer-preference'

export const useAppSettingsStore = defineStore('appSettings', () => {
  const enableEruda = useStorage<boolean>('app-settings-enable-eruda', false)
  const customMapTilerKey = useStorage<string>('app-settings-custom-maptiler-key', '')
  const customTileUrl = useStorage<string>('app-settings-custom-tile-url', '')
  const customTileName = useStorage<string>('app-settings-custom-tile-name', 'Пользовательские тайлы')
  const activeTileSource = useStorage<TileSourceId>(
    tileSourceStorageKey,
    'maptilerStreets',
    undefined,
    {
      flush: 'sync',
      serializer: { read: parseTileSource, write: source => source },
    },
  )

  return {
    enableEruda,
    customMapTilerKey,
    customTileUrl,
    customTileName,
    activeTileSource,
  }
})
