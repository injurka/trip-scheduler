import type { Row } from './journey'
import type { MapPoint, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'

function photoAnchor(item: MapPoint | MapRoute) {
  const point = 'coordinates' in item ? item : item.points.findLast(p => p.type !== 'connect' && isValidCoordinate(p.coordinates))

  if (point && isValidCoordinate(point.coordinates))
    return { item, coords: point.coordinates }
}

export function planPhotos(row: Row) {
  const sections = row.activity.sections ?? []
  const anchors = [...row.points, ...row.routes].flatMap((item) => {
    const anchor = photoAnchor(item)
    const index = sections.findIndex(s => s.type === 'geolocation' && (
      'coordinates' in item ? s.points.some(p => p.id === item.id) : s.routes.some(r => r.id === item.id)
    ))

    return anchor ? [{ ...anchor, index }] : []
  })

  const seen = new Set<string>()

  return sections.flatMap((section, index) => {
    if (section.type !== 'gallery' || !anchors.length)
      return []

    // Synthetic flights and metro rides can lack a matching geolocation block.
    const distance = (i: number) => i < 0 ? Infinity : Math.abs(i - index)
    const anchor = anchors.reduce((best, next) => distance(next.index) < distance(best.index) ? next : best)

    return (section.imageUrls ?? []).flatMap((url) => {
      const key = JSON.stringify([anchor.coords, url])

      if (!url || seen.has(key))
        return []

      seen.add(key)

      return [{ url, coords: anchor.coords, item: anchor.item, title: row.activity.title }]
    })
  })
}
