import type { Coordinate, TransportMode } from '../geolocation-section/models/types'

export interface TransportStop {
  name: string
  coordinates?: Coordinate
  airport?: string
  city?: string
}

export interface TransportLeg {
  id: string
  date?: string
  label: string
  from: TransportStop
  to: TransportStop
  mode: TransportMode
  color?: string
}
