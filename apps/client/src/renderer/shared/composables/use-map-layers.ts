import { computed } from 'vue'
import { getEffectiveMapTilerKey, getMapStyle, TILE_SOURCES_META } from '~/shared/lib/map-styles-sources'
import { useAppSettingsStore } from '~/shared/store/app-settings.store'

export function useMapLayers() {
  const settings = useAppSettingsStore()
  const layers = computed(() => {
    const hasKey = Boolean(settings.customMapTilerKey || getEffectiveMapTilerKey())

    return Object.entries(TILE_SOURCES_META)
      .filter(([id]) => hasKey || id === 'osm' || id === 'custom')
      .map(([id, { label, icon }]) => ({
        id,
        label: id === 'custom' ? settings.customTileName || label : label,
        icon,
      }))
  })
  const activeLayer = computed({
    get: () => layers.value.some(layer => layer.id === settings.activeTileSource) ? settings.activeTileSource : 'osm',
    set: (id: string) => {
      if (Object.hasOwn(TILE_SOURCES_META, id))
        settings.activeTileSource = id as keyof typeof TILE_SOURCES_META
    },
  })
  const style = computed(() => {
    // Style URLs are read from storage. Track changes to the corresponding preferences.
    void settings.customTileUrl
    void settings.customMapTilerKey

    return getMapStyle(activeLayer.value)
  })

  return {
    activeLayer,
    layers,
    style,
    presets: computed(() => settings.tilePresets),
    selectedPresetId: computed(() => settings.selectedPreset?.id),
    applyPreset: settings.applyTilePreset,
    configure: settings.openTileSettings,
  }
}
