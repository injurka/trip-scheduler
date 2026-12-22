import type { ParsedDay } from '../types'
import type { CityAliases } from './day-context'
import type { GeoCache } from './geocode'
import { parseActivitiesFromMarkdown, stripFrontmatter } from '../parsers/activity'
import { extractGpxReferences } from '../parsers/gpx'
import { extractLocationsFromText } from '../parsers/location'
import { resolveActivityLocationContext, resolveDayLocationContext, resolveLocationLocationContext } from './day-context'
import { buildGeocodeCacheKey } from './geocode'

/**
 * Заранее наполняет кеш координатами, которые уже есть в map-ссылках вольта.
 * Это позволяет маршрутным ссылкам с тем же местом, но другим отображаемым именем
 * (например, отель в route-ссылке и его координатная ссылка в другой активности)
 * находиться через alias-поиск без лишнего сетевого запроса.
 */
export function seedGeocodeCacheFromEmbedded(
  days: ParsedDay[],
  geoCache: GeoCache,
  cities: string[],
  cityAliases?: CityAliases,
): number {
  let added = 0
  for (const day of days) {
    const dayContext = resolveDayLocationContext(day, cities, cityAliases)
    const activities = parseActivitiesFromMarkdown(stripFrontmatter(day.rawContent))
    for (const activity of activities) {
      const description = (activity.sections ?? [])
        .filter(section => section.type === 'description' && typeof section.text === 'string' && section.text)
        .map(section => section.type === 'description' ? section.text || '' : '')
        .join('\n\n')
      let text = description
      for (const ref of extractGpxReferences(text)) {
        if (text.includes(ref.rawText))
          text = text.split(ref.rawText).join('')
      }
      const locations = extractLocationsFromText(text)
      const activityText = `${activity.title} ${description}`
      const knownCities = dayContext.multiCity ? [...new Set([...cities, ...dayContext.routeCities])] : cities
      const activityContext = resolveActivityLocationContext(activityText, dayContext.locationContext, knownCities, cityAliases, dayContext.multiCity)
      for (const loc of locations) {
        if (!loc.coordinates)
          continue
        const locContext = resolveLocationLocationContext(
          `${loc.name} ${loc.query} ${loc.externalUrl || ''}`,
          activityText,
          activityContext,
          knownCities,
          cityAliases,
          dayContext.multiCity,
        )
        for (const value of [loc.query, loc.name]) {
          if (!value)
            continue
          const key = buildGeocodeCacheKey(value, locContext)
          if (key.startsWith('__') || geoCache.has(key))
            continue
          geoCache.set(key, {
            coordinates: [loc.coordinates[0], loc.coordinates[1]],
            updatedAt: new Date().toISOString(),
            source: 'embedded',
          })
          added++
        }
      }
    }
  }
  return added
}
