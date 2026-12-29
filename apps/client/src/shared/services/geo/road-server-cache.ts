import type { RoadRecord } from './road-geometry-cache'
import type { RouterInput } from '~/shared/types/trpc'
import Polyline from '@mapbox/polyline'
import { isValidCoordinate } from './geo-utils'
import { markRoadSynced, saveRoadGeometry } from './road-geometry-cache'

type Payload = RouterInput['geo']['writeRoadCache']
type Entry = Payload['routes'][number]

interface CacheApi {
  read: (input: RouterInput['geo']['readRoadCache'], signal: AbortSignal) => Promise<Entry[]>
  write: (input: Payload) => Promise<unknown>
}

async function digest(key: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))

  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('')
}

export function createRoadCache(tripId: string, api: CacheApi) {
  const queue = new Map<string, RoadRecord>()

  let writes = Promise.resolve()

  function flush() {
    if (!queue.size)
      return

    const entries = [...queue]
    queue.clear()
    writes = writes.then(() => upload(entries))

    return writes
  }

  async function upload(entries: [string, RoadRecord][]) {
    try {
      const routes = await Promise.all(entries.map(async ([key, record]) => ({
        key: await digest(key),
        geometry: Polyline.encode(record.geometry.map(([lng, lat]) => [lat, lng])),
        distance: record.distance,
        duration: record.duration,
        savedAt: record.savedAt,
      })))
      const valid = routes.filter(r => r.geometry.length <= 65536)

      if (!valid.length)
        return

      await api.write({ tripId, routes: valid })

      for (const [i, [key, record]] of entries.entries()) {
        if (valid.includes(routes[i]!))
          void markRoadSynced(key, record.savedAt, tripId)
      }
    }
    catch {
      // Unsent local records are retried on the next visit.
    }
  }

  return {
    flush,
    enqueue(key: string, record: RoadRecord) {
      if (record.syncedTripId === tripId || !Number.isFinite(record.distance) || !Number.isFinite(record.duration)
        || !(record.savedAt > Date.now() - 90 * 86400000)) {
        return
      }

      queue.set(key, record)

      if (queue.size >= 10)
        void flush()
    },
    async read(keys: string[], signal: AbortSignal) {
      const hits = new Map<string, RoadRecord>()

      try {
        const deadline = AbortSignal.any([signal, AbortSignal.timeout(4000)])

        for (let i = 0; i < keys.length && !deadline.aborted; i += 50) {
          const ids = new Map(await Promise.all(keys.slice(i, i + 50).map(async key => [await digest(key), key] as const)))
          const rows = await api.read({ tripId, keys: [...ids.keys()] }, deadline)

          for (const row of rows) {
            const key = ids.get(row.key)

            if (!key || deadline.aborted)
              continue

            const geometry = Polyline.decode(row.geometry).map(([lat, lng]): [number, number] => [lng, lat])

            if (geometry.length < 2 || !geometry.every(isValidCoordinate))
              continue

            const record = {
              geometry,
              distance: row.distance,
              duration: row.duration,
              savedAt: row.savedAt,
              syncedTripId: tripId,
            }
            hits.set(key, record)
            void saveRoadGeometry(key, record)
          }
        }
      }
      catch {
        // Cache misses and unavailable servers both fall back to normal routing.
      }

      return hits
    },
  }
}

export async function connectRoadCache(tripId: string) {
  if (!crypto.subtle || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(tripId))
    return

  const { useAuthStore } = await import('~/shared/store/auth.store')

  if (!useAuthStore().isAuthenticated)
    return

  const { trpc } = await import('../trpc/trpc.service')

  return createRoadCache(tripId, {
    read: (input, signal) => trpc.geo.readRoadCache.mutate(input, { signal }),
    write: input => trpc.geo.writeRoadCache.mutate(input, { signal: AbortSignal.timeout(10000) }),
  })
}
