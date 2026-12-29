import type { ExportPoint, ExportRoute, MapGroup } from './map-data'
import type { MapPoint, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import type { Trip } from '~/shared/types/models/trip'
import { invoke } from '@tauri-apps/api/core'
import { strToU8, zipSync } from 'fflate'
import { getRouteColor } from '~/components/03.domain/trip-info/geolocation-section/constant/route-color'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'
import { resolveGroups } from './map-data'

export interface MapsMeExportResult {
  success: boolean
  message: string
  fileName?: string
  status?: string
}

const MAPSME_COLORS = [
  'red',
  'blue',
  'purple',
  'yellow',
  'pink',
  'brown',
  'green',
  'orange',
  'deeppurple',
  'lightblue',
] as const

type MapsMeColor = typeof MAPSME_COLORS[number]

/**
 * Конвертирует стандартный HEX цвет в формат KML (AABBGGRR).
 */
function hexToKmlColor(hex?: string): string {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#'))
    return 'ff0000ff'

  let c = hex.replace('#', '')

  if (c.length === 3)
    c = c.split('').map(x => x + x).join('')

  if (!/^[a-f0-9]{6}$/i.test(c))
    return 'ff0000ff'

  const r = c.substring(0, 2)
  const g = c.substring(2, 4)
  const b = c.substring(4, 6)

  return `ff${b}${g}${r}`.toLowerCase()
}

/**
 * Определяет цвет булавки в зависимости от типа точки и категории активности
 */
function getPlacemarkColor(point: ExportPoint): MapsMeColor {
  // 1. Сначала проверяем системные точки маршрута
  if (point.type === 'start')
    return 'green'

  if (point.type === 'end')
    return 'red'

  // 2. Затем смотрим на тег активности
  if (point.activityTag) {
    switch (point.activityTag) {
      case 'food': return 'orange'
      case 'attraction': return 'purple'
      case 'transport': return 'blue'
      case 'walk': return 'brown'
      case 'relax': return 'lightblue'
      case 'activity': return 'deeppurple'
    }
  }

  // Цвет по умолчанию
  return 'red'
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = ''
  const len = bytes.byteLength
  const chunkSize = 8192

  for (let i = 0; i < len; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, len))
    binary += String.fromCharCode(...chunk)
  }

  return btoa(binary)
}

function getExportFileName(trip: Pick<Trip, 'id' | 'title'>): string {
  const baseName = (trip.title || trip.id || 'trip').trim().replace(/[/\\?%*:|"<>]/g, '_')

  return `${baseName}.kmz`
}

function isTauriApp(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export type MapTarget = 'earth' | 'mapsme'

function xml(value: string) {
  return value.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function description(lines: (string | undefined)[], photo?: string) {
  const html = lines.filter((s): s is string => !!s).map(xml).join('<br/>')
  const preview = photo ? `<br/><img src="${photo}" width="320"/>` : ''

  return html || preview ? `<description>${xml(html + preview)}</description>` : ''
}

function pointKml(point: ExportPoint, dayStyle: string | undefined, photo?: string) {
  if (!isValidCoordinate(point.coordinates))
    return ''

  const name = xml(point.comment || point.address || point.title || 'Точка')
  const info = description([point.details, point.comment ? point.address : undefined], photo)
  const style = dayStyle ? `<styleUrl>#${dayStyle}</styleUrl>` : `<styleUrl>#placemark-${getPlacemarkColor(point)}</styleUrl>`
  const data = dayStyle ? '' : `<ExtendedData><mwm:customName>${name}</mwm:customName><mwm:scale>15</mwm:scale></ExtendedData>`

  return `<Placemark><name>${name}</name>${info}${style}${data}<Point><coordinates>${point.coordinates.slice(0, 2).join(',')}</coordinates></Point></Placemark>`
}

const modes = {
  foot: 'Пешком',
  bike: 'Велосипед',
  car: 'Автомобиль',
  transit: 'Транспорт',
  cable: 'Канатный транспорт',
}

function routeKml(
  route: ExportRoute,
  earth: boolean,
  styles: Map<string, string>,
  photo?: string,
) {
  const coords = route.geometry

  if (!coords || coords.length < 2 || !coords.every(isValidCoordinate))
    return ''

  const color = hexToKmlColor(route.transportMode === 'cable' ? getRouteColor(route) : route.color || getRouteColor(route))
  const id = `route-style-${color}`
  styles.set(id, `<Style id="${id}"><LineStyle><color>${color}</color><width>5</width></LineStyle></Style>`)
  const name = xml((route.isDirect ? 'Схема · ' : '') + (route.title || 'Маршрут'))
  const info = routeDescription(route, photo)
  const data = earth ? '' : '<ExtendedData><mwm:visibility>1</mwm:visibility></ExtendedData>'
  const path = coords.map(([x, y]) => `${x},${y}`).join(' ')

  return `<Placemark><name>${name}</name>${info}<styleUrl>#${id}</styleUrl>${data}<LineString><tessellate>1</tessellate><coordinates>${path}</coordinates></LineString></Placemark>`
}

function routeDescription(route: ExportRoute, photo?: string) {
  const mode = route.isMetro ? 'Метро · по станциям' : route.transportMode && modes[route.transportMode]
  const stops = route.isMetro ? route.points.map(p => p.address).join(' → ') : undefined

  return description([route.details, mode, stops, route.isDirect ? 'Условная линия между точками. Фактический путь может отличаться.' : undefined], photo)
}

function pinStyle(id: string, href: string) {
  return `<Style id="${id}"><IconStyle><Icon><href>${href}</href></Icon></IconStyle></Style>`
}

export function buildKmz(
  trip: Pick<Trip, 'id' | 'title'>,
  groups: MapGroup[],
  target: MapTarget,
  photos = new Map<string, Uint8Array>(),
) {
  const earth = target === 'earth'
  const styles = new Map<string, string>()
  const files: Record<string, Uint8Array> = {}
  const paths = new Map<string, string>()

  if (earth) {
    for (const [url, bytes] of photos) {
      const path = `files/photo-${paths.size}.jpg`
      paths.set(url, path)
      files[path] = bytes
    }
  }
  else {
    for (const color of MAPSME_COLORS) {
      const id = `placemark-${color}`
      styles.set(id, pinStyle(id, `http://maps.me/placemarks/${id}.png`))
    }
  }

  const pins = ['red', 'blue', 'grn', 'purple', 'ylw', 'pink', 'ltblu']
  const content = groups.map((group, i) => {
    const color = pins[i % pins.length]
    const styleId = `day-${i}`

    if (earth)
      styles.set(styleId, pinStyle(styleId, `https://maps.google.com/mapfiles/kml/pushpin/${color}-pushpin.png`))

    const points = group.points.map(point => pointKml(point, earth ? styleId : undefined, paths.get(point.photo ?? ''))).join('')
    const lines = group.routes.map(route => routeKml(
      route,
      earth,
      styles,
      paths.get(route.photo ?? ''),
    )).join('')

    if (!earth)
      return points + lines

    const info = group.missing.length ? description(['Без координат', ...group.missing]) : ''

    return points || lines || info ? `<Folder><name>${xml(group.title)}</name>${info}${points}${lines}</Folder>` : ''
  }).join('')

  if (!content.includes('<Placemark>'))
    throw new Error('В поездке нет точек или маршрутов с координатами')

  const ns = earth ? '' : ' xmlns:mwm="https://maps.me"'
  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"${ns}><Document>
<name>${xml(trip.title)}</name>
<description>© OpenStreetMap contributors · https://www.openstreetmap.org/copyright</description>
${[...styles.values()].join('\n')}
${content}</Document></kml>`
  const id = trip.id.replace(/[^\w-]/g, '_') || 'trip'
  files[earth ? 'doc.kml' : `${id}.kml`] = strToU8(kml)

  return zipSync(files, { level: 4 })
}

export async function saveKmz(trip: Pick<Trip, 'id' | 'title'>, bytes: Uint8Array<ArrayBuffer>, target: MapTarget): Promise<MapsMeExportResult> {
  const fileName = getExportFileName(trip).replace(/\.kmz$/, target === 'earth' ? ' — Google Earth.kmz' : '.kmz')

  if (isTauriApp()) {
    const result = await invoke<MapsMeExportResult>('export_and_open_in_mapsme', {
      fileName,
      base64Data: uint8ArrayToBase64(bytes),
      googleEarth: target === 'earth',
    })

    return { ...result, success: true }
  }

  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.google-earth.kmz' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)

  try {
    link.click()
  }
  finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return { success: true, message: 'Файл KMZ подготовлен', fileName, status: 'downloaded' }
}

export async function exportToMapsMe(trip: Pick<Trip, 'id' | 'title'> | null, points: MapPoint[], routes: MapRoute[]) {
  if (!trip)
    return

  const groups = await resolveGroups([{ title: trip.title, points, routes, missing: [] }], {
    tripId: trip.id,
    signal: new AbortController().signal,
    progress: () => {},
  })
  const bytes = buildKmz(trip, groups, 'mapsme')

  return saveKmz(trip, bytes, 'mapsme')
}
