import type { TileSourceId } from './map-styles-sources'
import type { TripWithDays } from '~/shared/types/models/trip'
import { isRecord } from '@injurka/type-utils'
import { parseTileSource, tileSourceStorageKey } from './map-layer-preference'
import { readTilePreferences, resolveTilePresets } from './maps/tile-presets'
import { calculateTripBoundingBox } from './tile-calc'

export interface OfflineMapOptions {
  areaIds?: string[]
  maxZoom?: 10 | 12 | 15
  style?: TileSourceId
  terrain?: boolean
  refresh?: boolean
}

export interface OfflineMapArea {
  id: string
  title: string
  trip: TripWithDays
}

export interface OfflineMapCoverage {
  areaId: string
  title: string
  maxZoom: number
  style: TileSourceId
  terrain: boolean
  savedAt: number
  revision?: string
}

export function getOfflineMapAreas(trip: TripWithDays): OfflineMapArea[] {
  const areas: OfflineMapArea[] = []
  const common = { ...trip, days: [] }

  if (calculateTripBoundingBox(common))
    areas.push({ id: 'common', title: 'Общие точки поездки', trip: common })

  for (const [index, day] of (trip.days ?? []).entries()) {
    const part = { ...trip, sections: [], days: [day] }

    if (calculateTripBoundingBox(part))
      areas.push({ id: day.id, title: `День ${index + 1}: ${day.title || day.date || 'Маршрут'}`, trip: part })
  }

  return areas
}

export function getSelectedMapAreas(trip: TripWithDays, options: OfflineMapOptions): OfflineMapArea[] {
  const selected = options.areaIds ? new Set(options.areaIds) : null

  return getOfflineMapAreas(trip).filter(area => !selected || selected.has(area.id))
}

export function getOfflineMapStyle(): TileSourceId {
  try {
    return parseTileSource(localStorage.getItem(tileSourceStorageKey))
  }
  catch {
    // Use the default style when settings are absent or malformed.
  }

  return 'maptilerStreets'
}

type Coordinate = [number, number]

/** Keep the coverage check and the tile planner on the exact same path. */
export function walkOfflineCoordinates(trip: TripWithDays, point: (value: Coordinate, previous?: Coordinate) => void) {
  const coordinate = (value: unknown): value is [number, number] => Array.isArray(value)
    && typeof value[0] === 'number' && typeof value[1] === 'number'
    && Number.isFinite(value[0]) && Number.isFinite(value[1])
    && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 85
  const walkArray = (values: unknown[], connected: boolean) => {
    let previous: [number, number] | undefined

    for (const item of values) {
      if (connected && coordinate(item)) {
        point(item, previous)
        previous = item
      }
      else {
        walk(item, connected)
      }
    }
  }
  function walk(value: unknown, connected = false) {
    if (coordinate(value)) {
      point(value)

      return
    }

    if (Array.isArray(value)) {
      walkArray(value, connected)
    }
    else if (isRecord(value)) {
      const location = [value.lon, value.lat]

      if (coordinate(location))
        point(location)

      for (const [key, item] of Object.entries(value)) {
        if (['coordinates', 'geometry', 'points', 'routes', 'center', 'location', 'content', 'sections', 'days', 'activities', 'bookings', 'data'].includes(key))
          walk(item, key === 'geometry' || key === 'coordinates')
      }
    }
  }
  walk(trip)
}

// A compact change detector. Titles and other non-spatial edits don't invalidate tiles.
export function mapAreaRevision(area: OfflineMapArea, style: TileSourceId): string {
  let hash = 2166136261
  function add(value: string) {
    for (let i = 0; i < value.length; i++)
      hash = Math.imul(hash ^ value.charCodeAt(i), 16777619)
  }

  if (style === 'custom') {
    const preferences = readTilePreferences()
    add(resolveTilePresets(preferences).find(preset => preset.id === preferences.selectedId)?.url ?? '')
  }

  walkOfflineCoordinates(area.trip, ([lon, lat], previous) => {
    add(`${previous ? '+' : ';'}${lon},${lat}`)
  })

  return (hash >>> 0).toString(36)
}

export function coversMapArea(part: OfflineMapCoverage, area: OfflineMapArea) {
  return part.areaId === area.id && part.revision === mapAreaRevision(area, part.style)
}
