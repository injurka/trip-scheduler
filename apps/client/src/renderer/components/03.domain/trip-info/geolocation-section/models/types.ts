import type { EActivitySectionType } from '~/shared/types/models/activity'

export type Coordinate = [number, number]

export type PointType = 'poi' | 'start' | 'via' | 'end' | 'connect'

export interface MarkerStyle {
  iconUrl?: string
  color?: string
  scale?: number
  opacity?: number
  zIndex?: number
}

export interface MapPoint {
  dayId?: string
  activityLabel?: string
  id: string
  coordinates: Coordinate
  type: PointType
  stationRole?: 'stop' | 'terminal' | 'transfer'
  isDraggable?: boolean
  draggable?: boolean
  style?: MarkerStyle
  address?: string
  comment?: string
  externalUrl?: string | null
}

export type TransportMode = 'foot' | 'bike' | 'car' | 'transit' | 'cable'

export interface MapRoute {
  dayId?: string
  source?: 'road' | 'gpx'
  overlay?: 'gps'
  displayColor?: string
  paired?: boolean
  separate?: boolean
  faded?: boolean
  timestamps?: number[]
  id: string
  title: string
  points: MapPoint[]
  color?: string
  transportMode?: TransportMode
  distance?: number
  duration?: number
  geometry?: Coordinate[]
  isVisible: boolean
  isFetching?: boolean
  transitKind?: 'bus' | 'monorail'
  isMetro?: boolean
  isFlight?: boolean
  isDirect?: boolean
}

export interface ActivitySectionGeolocation {
  id: string
  type: typeof EActivitySectionType.GEOLOCATION
  isAttached?: boolean
  title?: string
  icon?: string

  points: MapPoint[]
  routes: MapRoute[]
  center?: Coordinate
  zoom?: number
}

export interface OSRMResponse {
  code: string
  routes: Array<{
    legs: Array<{
      steps: unknown[]
      weight: number
      summary: string
      duration: number
      distance: number
    }>
    weight_name: string
    weight: number
    duration: number
    distance: number
    geometry: string
  }>
  waypoints: Array<{
    hint: string
    location: [number, number]
    name: string
    distance: number
  }>
}
