import type { Map as TrackMap } from 'maplibre-gl'

// Layer IDs and style specifications belong together. The composable owns reactive data and events.
export const ROUTE_SOURCE_ID = 'day-track-route-source'
export const PROGRESS_SOURCE_ID = 'day-track-progress-source'
export const POINTS_SOURCE_ID = 'day-track-points-source'
export const PHOTO_ROUTE_SOURCE_ID = 'day-track-photo-route-source'
export const GAP_SOURCE_ID = 'day-track-review-gap'
export const SELECTION_SOURCE_ID = 'day-track-selection-source'

const ROUTE_LAYER_ID = 'day-track-route-layer'
const PROGRESS_GLOW_LAYER_ID = 'day-track-progress-glow-layer'
const PROGRESS_LINE_LAYER_ID = 'day-track-progress-line-layer'
export const POINTS_LAYER_ID = 'day-track-points-layer'
const PHOTO_ROUTE_LAYER_ID = 'day-track-photo-route-layer'

export function createEmptyFeatureCollection(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] }
}

export function ensureRouteAndProgressLayers(map: TrackMap) {
  if (!map.getSource(ROUTE_SOURCE_ID)) {
    map.addSource(ROUTE_SOURCE_ID, {
      type: 'geojson',
      tolerance: 0,
      data: { type: 'FeatureCollection', features: [] },
    })
  }

  if (!map.getLayer(ROUTE_LAYER_ID)) {
    map.addLayer({
      id: ROUTE_LAYER_ID,
      filter: ['!=', ['get', 'estimated'], true],
      type: 'line',
      source: ROUTE_SOURCE_ID,
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': ['get', 'width'],
        'line-opacity': 0.95,
      },
    })
  }

  if (!map.getSource(PROGRESS_SOURCE_ID)) {
    map.addSource(PROGRESS_SOURCE_ID, {
      type: 'geojson',
      tolerance: 0,
      data: { type: 'FeatureCollection', features: [] },
    })
  }

  if (!map.getLayer(PROGRESS_GLOW_LAYER_ID)) {
    map.addLayer({
      id: PROGRESS_GLOW_LAYER_ID,
      filter: ['!=', ['get', 'estimated'], true],
      type: 'line',
      source: PROGRESS_SOURCE_ID,
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': ['get', 'glowColor'],
        'line-width': 8,
        'line-opacity': 0.8,
      },
    })
  }

  if (!map.getLayer(PROGRESS_LINE_LAYER_ID)) {
    map.addLayer({
      id: PROGRESS_LINE_LAYER_ID,
      filter: ['!=', ['get', 'estimated'], true],
      type: 'line',
      source: PROGRESS_SOURCE_ID,
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': ['get', 'color'],
        'line-width': 4.5,
      },
    })
  }

  if (!map.getLayer('day-track-estimated-metro')) {
    map.addLayer({
      id: 'day-track-estimated-metro',
      type: 'line',
      source: ROUTE_SOURCE_ID,
      filter: ['==', ['get', 'estimated'], true],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-dasharray': [1.8, 2] },
    })
  }
}

export const STOPS_SOURCE_ID = 'day-track-stops-source'
export const STOP_POINT_LAYER_ID = 'day-track-stop-points'

function ensureStopLayers(map: TrackMap) {
  if (!map.getSource(STOPS_SOURCE_ID)) {
    map.addSource(STOPS_SOURCE_ID, {
      type: 'geojson',
      data: createEmptyFeatureCollection(),
    })
    map.addLayer({
      id: STOP_POINT_LAYER_ID,
      type: 'circle',
      source: STOPS_SOURCE_ID,
      paint: {
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          7,
          1.5,
          11,
          2.2,
          14,
          3.0,
          16,
          4.5,
          18,
          6.0,
        ],
        'circle-color': '#64748b',
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': [
          'interpolate',
          ['linear'],
          ['zoom'],
          7,
          0.4,
          11,
          0.6,
          14,
          0.8,
          16,
          1.2,
          18,
          1.5,
        ],
      },
    })
  }
}

export function ensurePointAndPhotoLayers(map: TrackMap, selection: GeoJSON.FeatureCollection) {
  ensureStopLayers(map)

  if (!map.getSource(POINTS_SOURCE_ID)) {
    map.addSource(POINTS_SOURCE_ID, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    })
  }

  if (!map.getLayer(POINTS_LAYER_ID)) {
    map.addLayer({
      id: POINTS_LAYER_ID,
      type: 'circle',
      source: POINTS_SOURCE_ID,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 7, 1.5, 12, 3, 16, ['get', 'radius']],
        'circle-color': ['get', 'color'],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 7, 0.3, 12, 0.8, 16, ['get', 'strokeWidth']],
      },
    })
  }

  if (!map.getSource(PHOTO_ROUTE_SOURCE_ID)) {
    map.addSource(PHOTO_ROUTE_SOURCE_ID, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    })
  }

  if (!map.getLayer(PHOTO_ROUTE_LAYER_ID)) {
    map.addLayer({
      id: PHOTO_ROUTE_LAYER_ID,
      type: 'line',
      source: PHOTO_ROUTE_SOURCE_ID,
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': '#3b82f6',
        'line-width': 2.5,
        'line-dasharray': [2, 3],
        'line-opacity': 0.75,
      },
    })
  }

  if (!map.getSource(SELECTION_SOURCE_ID))
    map.addSource(SELECTION_SOURCE_ID, { type: 'geojson', data: selection })

  if (!map.getLayer('day-track-selection-point')) {
    map.addLayer({
      id: 'day-track-selection-point',
      type: 'circle',
      source: SELECTION_SOURCE_ID,
      paint: {
        'circle-radius': 8,
        'circle-color': ['get', 'color'],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 3,
      },
    })
  }
}

export function ensureStopLabelLayer(map: TrackMap) {
  if (map.getLayer('day-track-stop-labels'))
    return

  map.addLayer({
    id: 'day-track-stop-labels',
    type: 'symbol',
    source: STOPS_SOURCE_ID,
    minzoom: 16.5,
    filter: ['!=', ['get', 'stopLabel'], ''],
    layout: {
      'text-field': ['get', 'stopLabel'],
      'text-size': [
        'interpolate',
        ['linear'],
        ['zoom'],
        16.5,
        11,
        18,
        12.5,
      ],
      'text-offset': [0, 1.2],
      'text-anchor': 'top',
      'text-optional': true,
      'text-padding': 8,
      'text-allow-overlap': false,
      'text-ignore-placement': false,
    },
    paint: { 'text-color': '#334155', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
  })
}

export function ensureStopAreaFillLayer(map: TrackMap) {
  if (map.getLayer('day-track-stop-areas'))
    return

  map.addLayer({
    id: 'day-track-stop-areas',
    type: 'fill',
    source: 'day-track-stop-areas',
    minzoom: 16,
    paint: { 'fill-color': '#64748b', 'fill-opacity': 0.10, 'fill-outline-color': '#64748b' },
  }, ROUTE_LAYER_ID)
}

/** Leave room for both actual overlays and a non-zero viewport on short landscape screens. */
export function visibleRoutePadding(
  width: number,
  height: number,
  header: number,
  footer: number,
) {
  const side = Math.min(40, width * 0.1)
  const top = Math.max(0, header) + 20
  const bottom = Math.max(0, footer) + 30
  const scale = Math.min(1, Math.max(0, height - 64) / (top + bottom))

  return { top: top * scale, bottom: bottom * scale, right: side, left: side }
}
