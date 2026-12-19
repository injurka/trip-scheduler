export interface TileSettings {
  name: string
  url: string
}

export interface TilePreset extends TileSettings {
  id: string
  icon: string
  badge?: string
}

export interface TilePreferences {
  selectedId: string
  overrides: Record<string, TileSettings>
}

export const tilePreferencesKey = 'app-settings-tile-presets'
export const personalTileId = 'personal'

export const TILE_PRESETS: TilePreset[] = [
  {
    id: personalTileId,
    name: 'Свои тайлы',
    url: '',
    icon: 'mdi:map-plus',
  },
  {
    id: 'carto-voyager',
    name: 'CARTO Voyager (Туризм)',
    url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
    icon: 'mdi:map-outline',
    badge: 'Популярно',
  },
  {
    id: 'esri-satellite',
    name: 'Esri Satellite (Спутник)',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    icon: 'mdi:satellite-variant',
    badge: 'HD',
  },
  {
    id: 'opentopomap',
    name: 'OpenTopoMap (Топография)',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    icon: 'mdi:image-filter-hdr',
  },
  {
    id: 'esri-topo',
    name: 'Esri Topo (Рельеф)',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
    icon: 'mdi:terrain',
  },
  {
    id: 'carto-light',
    name: 'CARTO Positron (Светлая)',
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png',
    icon: 'mdi:white-balance-sunny',
  },
  {
    id: 'carto-dark',
    name: 'CARTO Dark (Тёмная)',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png',
    icon: 'mdi:weather-night',
  },
  {
    id: 'esri-street',
    name: 'Esri Street (Дороги)',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    icon: 'mdi:road',
  },
  {
    id: 'osm-de',
    name: 'OSM Standard',
    url: 'https://tile.openstreetmap.de/{z}/{x}/{y}.png',
    icon: 'mdi:map-marker-path',
  },
  {
    id: 'osm-hot',
    name: 'OSM Humanitarian (HOT)',
    url: 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
    icon: 'mdi:heart-pulse',
  },
]

function readLegacyString(storage: Storage, key: string) {
  const value = storage.getItem(key) ?? ''

  return value.replace(/^"(.*)"$/, '$1').trim()
}

export function readTilePreferences(storage: Storage | undefined = globalThis.localStorage): TilePreferences {
  const empty = { selectedId: personalTileId, overrides: {} }

  if (!storage)
    return empty

  const raw = storage.getItem(tilePreferencesKey)

  if (raw)
    return parseTilePreferences(raw)

  // Старые версии сохраняли только последнюю пару URL и названия.
  const url = readLegacyString(storage, 'app-settings-custom-tile-url')

  if (!url)
    return empty

  const preset = TILE_PRESETS.find(item => item.url === url)
  const selectedId = preset?.id ?? personalTileId
  const name = readLegacyString(storage, 'app-settings-custom-tile-name') || preset?.name || 'Свои тайлы'

  return { selectedId, overrides: { [selectedId]: { url, name } } }
}

export function resolveTilePresets(preferences: TilePreferences): TilePreset[] {
  return TILE_PRESETS.map((preset) => {
    const saved = preferences.overrides[preset.id]

    return {
      ...preset,
      name: typeof saved?.name === 'string' ? saved.name.trim() || preset.name : preset.name,
      url: typeof saved?.url === 'string' ? saved.url.trim() || preset.url : preset.url,
    }
  })
}

export function parseTilePreferences(raw: string): TilePreferences {
  try {
    const data: TilePreferences = JSON.parse(raw)

    if (TILE_PRESETS.some(preset => preset.id === data.selectedId) && data.overrides && typeof data.overrides === 'object')
      return data
  }
  catch {}

  return { selectedId: personalTileId, overrides: {} }
}
