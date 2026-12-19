import type { TileSourceId } from '../lib/map-styles-sources'
import type { TileSettings } from '../lib/maps/tile-presets'
import { useStorage } from '@vueuse/core'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { parseTileSource, tileSourceStorageKey } from '../lib/map-layer-preference'
import { parseTilePreferences, readTilePreferences, resolveTilePresets, tilePreferencesKey } from '../lib/maps/tile-presets'

export const useAppSettingsStore = defineStore('appSettings', () => {
  const enableEruda = useStorage<boolean>('app-settings-enable-eruda', false)
  const customMapTilerKey = useStorage(
    'app-settings-custom-maptiler-key',
    '',
    undefined,
    { flush: 'sync' },
  )
  const tileSettingsOpen = ref(false)
  const tileSettingsTarget = shallowRef<HTMLElement>()
  const tilePreferences = useStorage(
    tilePreferencesKey,
    readTilePreferences(),
    undefined,
    {
      flush: 'sync',
      serializer: { read: parseTilePreferences, write: value => JSON.stringify(value) },
    },
  )
  const tilePresets = computed(() => resolveTilePresets(tilePreferences.value))
  const selectedPreset = computed(() => tilePresets.value.find(item => item.id === tilePreferences.value.selectedId))
  const customTileUrl = computed(() => selectedPreset.value?.url ?? '')
  const customTileName = computed(() => selectedPreset.value?.name ?? 'Свои тайлы')
  const activeTileSource = useStorage<TileSourceId>(
    tileSourceStorageKey,
    'maptilerStreets',
    undefined,
    {
      flush: 'sync',
      serializer: { read: parseTileSource, write: source => source },
    },
  )

  function openTileSettings(target?: HTMLElement) {
    tileSettingsTarget.value = target
    tileSettingsOpen.value = true
  }

  function saveTileSettings(id: string, settings?: TileSettings) {
    if (settings)
      tilePreferences.value.overrides[id] = settings
    else
      delete tilePreferences.value.overrides[id]

    if (activeTileSource.value === 'custom' && !customTileUrl.value)
      activeTileSource.value = 'maptilerStreets'
  }

  function applyTilePreset(id: string) {
    if (!tilePresets.value.some(preset => preset.id === id && preset.url))
      return

    tilePreferences.value.selectedId = id
    activeTileSource.value = 'custom'
  }

  return {
    tilePresets,
    selectedPreset,
    tileSettingsOpen,
    tileSettingsTarget,
    openTileSettings,
    saveTileSettings,
    applyTilePreset,
    enableEruda,
    customMapTilerKey,
    customTileUrl,
    customTileName,
    activeTileSource,
  }
})
