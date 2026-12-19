import type { TileSourceId } from './map-styles-sources'

export const tileSourceStorageKey = 'app-settings-active-tile-source'

export function parseTileSource(raw: string | null): TileSourceId {
  // VueUse stores strings directly. Older settings can contain JSON strings.
  const source = raw?.replace(/^"([^"]+)"$/, '$1')

  switch (source) {
    case 'maptilerStreets':
    case 'maptilerOutdoor':
    case 'satellite':
    case 'osm':
    case 'custom':
      return source
    default:
      return 'maptilerStreets'
  }
}
