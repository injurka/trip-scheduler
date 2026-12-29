import type { db } from 'db'
import { geoCatalogVersions, geoPlaceNames, geoPlaces } from 'db/schema'
import { and, countDistinct, desc, eq, inArray, min } from 'drizzle-orm'
import { measureDbQuery } from '~/lib/db-monitoring'
import { normalizeName } from '~/modules/geo/normalize-name'

type Read = Pick<typeof db, 'select' | 'selectDistinctOn'>
interface Place { countryCode: string, city: string | null }
interface Center { lat: number, lng: number }

// Only public settlement centers from the current catalog. A name alone cannot
// distinguish two cities in the same country, even when one has more residents.
export async function visitorCenters(tx: Read, places: Place[]): Promise<Array<Center | null>> {
  const names = places.map(place => normalizeName(place.city ?? ''))
  const uniqueNames = [...new Set(names.filter(Boolean))]
  if (!uniqueNames.length)
    return places.map(() => null)

  const countries = [...new Set(places.map(place => place.countryCode))]
  const current = tx.select({ id: geoCatalogVersions.id }).from(geoCatalogVersions).where(eq(geoCatalogVersions.state, 'ready')).orderBy(desc(geoCatalogVersions.publishedAt)).limit(1)
  const rows = await measureDbQuery('geoCatalog', 'select', () => tx.select({
    countryCode: geoPlaces.countryCode,
    name: geoPlaceNames.normalizedName,
    lat: min(geoPlaces.latitude),
    lng: min(geoPlaces.longitude),
  }).from(geoPlaceNames).innerJoin(geoPlaces, eq(geoPlaceNames.placeId, geoPlaces.id)).where(and(
    eq(geoPlaces.catalogVersion, current),
    eq(geoPlaces.kind, 'settlement'),
    eq(geoPlaces.retired, false),
    eq(geoPlaces.sourcePresentInLatestSubset, true),
    eq(geoPlaceNames.isHistorical, false),
    inArray(geoPlaceNames.normalizedName, uniqueNames),
    inArray(geoPlaces.countryCode, countries),
  )).groupBy(geoPlaces.countryCode, geoPlaceNames.normalizedName).having(eq(countDistinct(geoPlaces.id), 1)))

  const centers = new Map<string, Center>()
  for (const { countryCode, name, lat, lng } of rows) {
    if (lat !== null && lng !== null)
      centers.set(`${countryCode}:${name}`, { lat, lng })
  }
  return places.map(({ countryCode }, i) => centers.get(`${countryCode}:${names[i]}`) ?? null)
}
