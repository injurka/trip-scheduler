import type { IActivity } from '../models/types'
import type { ActivitySectionGeolocation } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import type { ActivitySectionMetro } from '~/shared/types/models/activity'
import { openExternalUrl } from '~/shared/lib/opener'
import { EActivitySectionType } from '~/shared/types/models/activity'

interface ActivityLocationSummary {
  label: string
  coordsText?: string
  mapsUrl: string
}

// eslint-disable-next-line complexity
export function extractActivityLocation(activity: IActivity): ActivityLocationSummary | null {
  const sections = activity.sections || []

  for (const sec of sections) {
    if (sec.type === EActivitySectionType.GEOLOCATION) {
      const geo = sec as ActivitySectionGeolocation
      const point = geo.points?.[0] || geo.routes?.[0]?.points?.[0]

      if (point) {
        const [lon, lat] = point.coordinates || []
        const hasValidCoords = Number.isFinite(lat) && Number.isFinite(lon)
        const coordsText = hasValidCoords ? `${lat.toFixed(5)}, ${lon.toFixed(5)}` : undefined
        const label = point.address || point.comment || geo.title || coordsText || 'Локация на карте'
        const mapsUrl = hasValidCoords
          ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`
          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(label)}`

        return { label, coordsText, mapsUrl }
      }
    }
    else if (sec.type === EActivitySectionType.METRO) {
      const metro = sec as ActivitySectionMetro
      const firstRide = metro.rides?.[0]

      if (firstRide?.startStation) {
        const label = `${firstRide.startStation} → ${firstRide.endStation}`

        return {
          label,
          mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(firstRide.startStation)}`,
        }
      }
    }
  }

  return null
}
export function openActivityMapRoute(activity: IActivity) {
  const loc = extractActivityLocation(activity)
  const url = loc?.mapsUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(activity.title)}`
  void openExternalUrl(url)
}
