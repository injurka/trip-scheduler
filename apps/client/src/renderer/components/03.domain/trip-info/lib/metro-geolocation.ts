import type { ActivitySections } from '~/shared/types/models/activity'

function stationName(text: string) {
  return text.toLowerCase().replace(/\s*\([^)]*\)/g, '').replace(/\b(?:mrt|metro|station)\b/g, '').replace(/\s+/g, ' ').trim()
}

// Older imports stored public transport links as car routes. Keep the saved
// sections intact for editing and hide only confirmed duplicates in read views.
export function visibleTravelSections(sections: ActivitySections = []): ActivitySections {
  const metro = sections.filter(section => section.type === 'metro' && section.mode === 'city')

  if (!metro.length)
    return sections

  const stations = new Set(metro.flatMap(section => section.type === 'metro'
    ? section.rides.flatMap(ride => [stationName(ride.startStation), stationName(ride.endStation)])
    : []))

  return sections.flatMap<ActivitySections[number]>((section) => {
    if (section.type !== 'geolocation')
      return [section]

    const routes = section.routes.filter((route) => {
      if (route.transportMode !== 'transit' && !(route.transportMode === 'car' && route.points.some(point => /[?&]travelmode=transit\b|!3e3\b/.test(point.externalUrl ?? ''))))
        return true

      const endpoints = route.title.split(/\s*(?:[→➔—–]|->)\s*/).map(stationName)
      const from = endpoints[0]
      const to = endpoints.at(-1)

      return !from || !to || endpoints.length < 2 || !metro.some(block =>
        block.type === 'metro' && block.rides.some((ride, index) =>
          stationName(ride.startStation) === from && block.rides.slice(index).some(last => stationName(last.endStation) === to)))
    })

    // A partially geocoded walking link can leave just the station as a POI.
    const points = section.points.filter((point) => {
      if (point.comment || !point.address || !point.externalUrl?.includes('/maps/dir/'))
        return true

      const name = stationName(point.address.split(',')[0]!.replace(/\s+(?:exit|entrance|выход|вход)\s+[\p{L}\d-]+$/iu, ''))

      return !name || !stations.has(name)
    })

    if (routes.length === section.routes.length && points.length === section.points.length)
      return [section]

    if (!routes.length && !points.length)
      return []

    const removed = new Set([
      ...section.points.filter(point => !points.includes(point)).map(point => point.address),
      ...section.routes.filter(route => !routes.includes(route)).map(route => route.title),
    ])
    const title = section.title?.split(' • ').filter(label => !removed.has(label)).join(' • ')

    return [{ ...section, title, points, routes }]
  })
}

export function compactMetroSections(input?: ActivitySections): ActivitySections {
  const sections = visibleTravelSections(input)

  if (!sections.some(section => section.type === 'metro'))
    return sections

  return sections.map((section, index) => {
    if (section.type !== 'geolocation' || section.isAttached || sections[index - 1]?.type !== 'description'
      || !section.routes.every(route => route.transportMode === 'foot')) {
      return section
    }

    return {
      ...section,
      title: section.title || (section.routes.length ? 'Пеший маршрут' : 'Ориентиры'),
      icon: section.icon || 'mdi:map-marker-outline',
      isAttached: true,
    }
  })
}
