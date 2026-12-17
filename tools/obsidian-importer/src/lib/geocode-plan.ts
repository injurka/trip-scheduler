import type { ParsedDay } from '../types'
import type { CityAliases } from './day-context'
import type { GeoCache } from './geocode'
import { parseActivitiesFromMarkdown, stripFrontmatter } from '../parsers/activity'
import { extractGpxReferences } from '../parsers/gpx'
import { extractLocationsFromText } from '../parsers/location'
import { resolveActivityLocationContext, resolveDayLocationContext, resolveLocationLocationContext } from './day-context'
import { peekGeocodeCache } from './geocode'

export type GeocodePlanStatus = 'embedded' | 'cache' | 'cache-negative' | 'network' | 'network-expired' | 'disabled' | 'connect'

export interface GeocodePlanItem {
  dayNumber: number
  activityTitle: string
  name: string
  query: string
  context?: string
  status: GeocodePlanStatus
}

export interface GeocodePlanSummary {
  total: number
  embedded: number
  cache: number
  cacheNegative: number
  network: number
  networkExpired: number
  disabled: number
  connect: number
}

export interface GeocodePlanOptions {
  geocode: boolean
  cities: string[]
  cityAliases?: CityAliases
}

export function buildGeocodePlan(
  days: ParsedDay[],
  geoCache: GeoCache,
  options: GeocodePlanOptions,
): { items: GeocodePlanItem[], summary: GeocodePlanSummary } {
  const items: GeocodePlanItem[] = []

  for (const day of days) {
    const dayContext = resolveDayLocationContext(day, options.cities, options.cityAliases)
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
      const knownCities = dayContext.multiCity ? [...new Set([...options.cities, ...dayContext.routeCities])] : options.cities
      const activityContext = resolveActivityLocationContext(activityText, dayContext.locationContext, knownCities, options.cityAliases, dayContext.multiCity)

      for (const loc of locations) {
        const locContext = resolveLocationLocationContext(
          `${loc.name} ${loc.query} ${loc.externalUrl || ''}`,
          activityText,
          activityContext,
          knownCities,
          options.cityAliases,
          dayContext.multiCity,
        )
        const item: GeocodePlanItem = {
          dayNumber: day.dayNumber,
          activityTitle: activity.title,
          name: loc.name,
          query: loc.query,
          context: locContext,
          status: 'network',
        }

        if (loc.coordinates) {
          item.status = 'embedded'
        }
        else if (loc.pointType === 'connect') {
          item.status = 'connect'
        }
        else if (!options.geocode) {
          item.status = 'disabled'
        }
        else {
          const queryPeek = peekGeocodeCache(loc.query, geoCache, locContext)
          if (queryPeek.status === 'hit') {
            item.status = 'cache'
          }
          else if (queryPeek.status === 'negative') {
            if (loc.name && loc.name !== loc.query) {
              const namePeek = peekGeocodeCache(loc.name, geoCache, locContext)
              if (namePeek.status === 'hit')
                item.status = 'cache'
              else if (namePeek.status === 'negative')
                item.status = 'cache-negative'
              else
                item.status = 'network'
            }
            else {
              item.status = 'cache-negative'
            }
          }
          else if (queryPeek.status === 'expired') {
            item.status = 'network-expired'
          }
        }

        items.push(item)
      }
    }
  }

  const summary: GeocodePlanSummary = {
    total: items.length,
    embedded: 0,
    cache: 0,
    cacheNegative: 0,
    network: 0,
    networkExpired: 0,
    disabled: 0,
    connect: 0,
  }
  for (const item of items) {
    if (item.status === 'cache')
      summary.cache++
    else if (item.status === 'cache-negative')
      summary.cacheNegative++
    else if (item.status === 'network-expired')
      summary.networkExpired++
    else
      summary[item.status]++
  }
  return { items, summary }
}
