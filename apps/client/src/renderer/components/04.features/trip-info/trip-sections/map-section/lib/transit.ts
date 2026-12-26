import type { Activity } from '~/shared/types/models/activity'

type TransitKind = 'bus' | 'monorail'

function serviceName(title: string) {
  const [name, path] = title.split(/\s+[·•|]\s+/)

  return path ? name.trim().toLowerCase() : undefined
}

function transportHint(text: string): TransitKind | undefined {
  const bus = /(?:^|[^\p{L}])(?:автобус\p{L}*|bus|🚌)(?!\p{L})/iu.test(text)
  const monorail = /(?:^|[^\p{L}])(?:монорельс\p{L}*|monorail|🚝)(?!\p{L})/iu.test(text)

  if (bus !== monorail)
    return bus ? 'bus' : 'monorail'
}

function matchesBus(buses: string[], name: string | undefined, count: number) {
  return name ? buses.includes(name) : count === 1 && buses.length > 0
}

function activityHint(activity: Activity) {
  const description = activity.sections?.flatMap(s => s.type === 'description' ? [s.text] : []).join(' ')

  return transportHint(activity.title) ?? transportHint(description ?? '')
}

function transitHints(activity: Activity) {
  const sections = activity.sections ?? []
  const routes = sections.flatMap(s => s.type === 'geolocation' ? s.routes : [])
    .filter(r => r.transportMode === 'transit' && !r.isMetro && !r.isFlight)
  const buses = sections.flatMap(s => s.type === 'bus' ? s.rides : []).map(ride => ride.route.trim().toLowerCase())

  const context = routes.length === 1 ? activityHint(activity) : undefined

  return routes.map((route) => {
    const name = serviceName(route.title)
    const hint = matchesBus(buses, name, routes.length)
      ? 'bus'
      : transportHint(route.title) ?? context

    return { id: route.id, name, hint } as const
  })
}

// Legacy transit routes have no subtype. Share unambiguous hints only within
// the same day's named service, never by colour, destination or city.
export function transitKinds(activities: Activity[]) {
  const kinds = new Map<string, TransitKind>()
  const services = new Map<string, Set<TransitKind>>()
  const entries = activities.flatMap(transitHints)

  for (const { id, name, hint } of entries) {
    if (!hint)
      continue

    kinds.set(id, hint)

    if (name) {
      const hints = services.get(name) ?? new Set<TransitKind>()
      hints.add(hint)
      services.set(name, hints)
    }
  }

  for (const { id, name, hint } of entries) {
    const hints = name && services.get(name)

    if (!hint && hints && hints.size === 1)
      kinds.set(id, [...hints][0])
  }

  return kinds
}
