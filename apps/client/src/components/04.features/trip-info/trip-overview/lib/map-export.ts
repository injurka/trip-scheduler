import type { MapExportOptions, MapGroup } from './map-data'
import type { MapTarget } from './mapsme-export'
import type { TransportLeg } from '~/components/03.domain/trip-info/lib/transport-leg'
import type { Day } from '~/shared/types/models/activity'
import type { Trip } from '~/shared/types/models/trip'
import { isAppOnline, onlineFetch } from '~/shared/lib/connectivity'
import { SERVER_URL } from '~/shared/lib/env'
import { getImageUrl } from '~/shared/lib/url'
import { prepareMapGroups } from './map-data'
import { buildKmz, saveKmz } from './mapsme-export'

async function loadPhotos(groups: MapGroup[], { signal, progress }: MapExportOptions) {
  const photos = new Map<string, Uint8Array>()
  const paths = [...new Set(groups.flatMap(g => [...g.points, ...g.routes].flatMap(item => item.photo ? [item.photo] : [])))]
  // Embed small previews only. Authenticated API URLs must never enter the KMZ.
  const origin = new URL(SERVER_URL || window.location.origin).origin
  let remaining = 8 * 1024 * 1024
  let index = 0
  let done = 0

  if (paths.length && isAppOnline())
    progress('Обработка фото', { done, total: paths.length })

  async function worker() {
    while (index < paths.length && remaining > 0 && isAppOnline()) {
      signal.throwIfAborted()
      const path = paths[index++]!

      try {
        const bytes = await readPreview(path, origin, signal)

        if (!bytes)
          continue

        if (bytes.length <= Math.min(remaining, 512000) && bytes[0] === 255 && bytes[1] === 216) {
          photos.set(path, bytes)
          remaining -= bytes.length
        }
      }
      catch {
        signal.throwIfAborted()
      }
      finally {
        if (!signal.aborted)
          progress('Обработка фото', { done: ++done, total: paths.length })
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])

  return photos
}

export async function exportTripMap(
  trip: Trip,
  days: Day[],
  legs: TransportLeg[],
  target: MapTarget,
  options: MapExportOptions,
) {
  const groups = await prepareMapGroups(
    days,
    legs,
    trip.cityRefs,
    { ...options, tripId: trip.id },
  )
  const photos = target === 'earth' ? await loadPhotos(groups, options) : undefined
  options.signal.throwIfAborted()
  const routes = groups.flatMap(group => group.routes)
  const missing = groups.reduce((count, group) => count + group.missing.length, 0)
  const diagrams = routes.filter(route => route.isDirect).length
  options.progress('Сохранение карты')
  const result = await saveKmz(trip, buildKmz(
    trip,
    groups,
    target,
    photos,
  ), target)

  return { message: result.message, missing, diagrams, count: routes.length }
}

async function readPreview(path: string, origin: string, signal: AbortSignal) {
  const url = new URL(getImageUrl(path, { w: 480, fmt: 'jpeg', q: 75 })!, window.location.href)

  if (url.origin !== origin || !url.pathname.includes('/image/'))
    return

  const response = await onlineFetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]), redirect: 'error' })

  if (!response.ok || !response.headers.get('content-type')?.startsWith('image/jpeg') || Number(response.headers.get('content-length')) > 512000)
    return

  return new Uint8Array(await response.arrayBuffer())
}
