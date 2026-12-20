import { isValidCoordinate } from './geo-utils'

export type AirportLookup = (iata?: string) => [number, number] | undefined

// OurAirports (public domain, https://ourairports.com/data/), indexed by IATA, [longitude, latitude].
export async function loadAirportLookup(): Promise<AirportLookup> {
  const coordinates: Record<string, number[]> = (await import('./data/airport-coordinates.json')).default

  return (iata) => {
    const point = coordinates[iata?.trim().toUpperCase() ?? '']

    return isValidCoordinate(point) ? point : undefined
  }
}
