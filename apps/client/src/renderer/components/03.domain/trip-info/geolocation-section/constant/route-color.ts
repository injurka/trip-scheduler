import type { MapRoute, TransportMode } from '../models/types'

const transportColors: Record<TransportMode, string> = {
  foot: '#15803D',
  car: '#2563EB',
  bike: '#D65A08',
  transit: '#7C3AED',
}

export function getRouteColor(route: Pick<MapRoute, 'transportMode' | 'color'>): string {
  const color = route.transportMode && transportColors[route.transportMode]

  return color || route.color || '#4363D8'
}
