import type { MapRoute, TransportMode } from '../models/types'

const transportColors: Record<TransportMode, string> = {
  foot: '#15803D',
  car: '#2563EB',
  bike: '#D65A08',
  transit: '#7C3AED',
  cable: '#C2410C',
}

export function getRouteColor(route: Pick<MapRoute, 'transportMode' | 'color' | 'isMetro'>): string {
  if ((route.isMetro || route.transportMode === 'transit') && route.color)
    return route.color

  const color = route.transportMode && transportColors[route.transportMode]

  return color || route.color || '#4363D8'
}
