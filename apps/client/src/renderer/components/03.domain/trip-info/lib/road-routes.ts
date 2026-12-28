import type { Coordinate, MapRoute } from '~/components/03.domain/trip-info/geolocation-section/models/types'
import type { RoadMetrics } from '~/shared/services/geo/road-geometry-cache'
import { promiseTimeout } from '@vueuse/core'
import { isAppOnline } from '~/shared/lib/connectivity'
import { isValidCoordinate } from '~/shared/services/geo/geo-utils'
import { readRoadGeometries, saveRoadGeometry } from '~/shared/services/geo/road-geometry-cache'
import { connectRoadCache } from '~/shared/services/geo/road-server-cache'
import { usePrivateOsrm } from '~/shared/services/geo/routing-provider'
import { routingService } from '~/shared/services/geo/routing.service'

// The public FOSSGIS routing service allows at most one request per second.
let nextRequestAt = 0

export function usableGeometry(coords?: Coordinate[]): coords is Coordinate[] {
  return !!coords && coords.length >= 2 && coords.every(isValidCoordinate)
    && coords.some(([x, y]) => x !== coords[0]![0] || y !== coords[0]![1])
}

export function getRoutingInput(route: MapRoute) {
  const mode = route.transportMode ?? 'foot'

  if (route.isFlight || route.isMetro || mode === 'transit' || mode === 'cable' || (!route.isDirect && usableGeometry(route.geometry)))
    return null

  const coordinates = route.points.map(point => point.coordinates)

  if (!usableGeometry(coordinates))
    return null

  return { mode, coordinates, privateOsrm: usePrivateOsrm.value, key: (usePrivateOsrm.value ? 'private:' : '') + JSON.stringify([mode, coordinates]) }
}

async function waitForPublicSlot(batchSignal: AbortSignal) {
  while (!batchSignal.aborted && nextRequestAt > Date.now())
    await promiseTimeout(nextRequestAt - Date.now())

  if (!batchSignal.aborted)
    nextRequestAt = Date.now() + 1000
}

async function fetchRoadGeometry(input: RoadInput, batchSignal: AbortSignal) {
  if (!usePrivateOsrm.value)
    await waitForPublicSlot(batchSignal)

  if (batchSignal.aborted || !isAppOnline() || input.privateOsrm !== usePrivateOsrm.value)
    return

  const signal = AbortSignal.any([batchSignal, AbortSignal.timeout(10000)])

  try {
    const result = await routingService.calculateRoute(input.coordinates, input.mode, signal)

    if (!signal.aborted && !result.isDirect && usableGeometry(result.geometry))
      return result
  }
  catch (error) {
    if (!signal.aborted)
      console.warn('[TripMap] Could not calculate road geometry:', error)
  }
}

type RoadInput = NonNullable<ReturnType<typeof getRoutingInput>>

function nextRoad(pending: Map<string, RoadInput>, priority?: (key: string) => boolean) {
  return (priority && Array.from(pending.keys()).find(priority)) ?? pending.keys().next().value!
}

// The overview only reads cached paths. Deferred routing still syncs existing records.
type RoadPolicy = 'cache-only' | 'sync-only' | 'cache-first'

async function openServerCache(tripId?: string) {
  if (tripId && isAppOnline())
    return connectRoadCache(tripId).catch(() => undefined)
}

async function restoreRoads(
  pending: Map<string, RoadInput>,
  geometries: Map<string, Coordinate[]>,
  signal: AbortSignal,
  policy: RoadPolicy,
  progress: (completed: number, total: number) => void,
  metrics?: Map<string, RoadMetrics>,
  tripId?: string,
) {
  const cached = await readRoadGeometries([...pending.keys()])

  if (signal.aborted)
    return

  function apply(records: typeof cached) {
    for (const [key, record] of records) {
      geometries.set(key, record.geometry)

      if (Number.isFinite(record.distance) && Number.isFinite(record.duration))
        metrics?.set(key, { distance: record.distance, duration: record.duration })

      pending.delete(key)
    }
  }

  apply(cached)

  if (cached.size)
    progress(cached.size, cached.size + pending.size)

  if (policy === 'cache-only' && !pending.size)
    return

  const server = await openServerCache(tripId)

  if (server && !signal.aborted) {
    if (policy !== 'cache-only') {
      for (const [key, record] of cached)
        server.enqueue(key, record)

      void server.flush()
    }

    const hits = await server.read([...pending.keys()], signal)

    if (!signal.aborted)
      apply(hits)
  }

  return server
}

export async function resolveRoadGeometries(
  pending: Map<string, RoadInput>,
  geometries: Map<string, Coordinate[]>,
  signal: AbortSignal,
  policy: RoadPolicy,
  progress: (completed: number, total: number) => void,
  metrics?: Map<string, RoadMetrics>,
  priority?: (key: string) => boolean,
  tripId?: string,
) {
  progress(0, pending.size)

  if (!pending.size)
    return

  const server = await restoreRoads(
    pending,
    geometries,
    signal,
    policy,
    progress,
    metrics,
    tripId,
  )

  if (signal.aborted)
    return

  if (policy !== 'cache-first') {
    progress(0, 0)

    return
  }

  const total = pending.size
  progress(0, total)
  let completed = 0

  try {
    while (pending.size) {
      const key = nextRoad(pending, priority)
      const input = pending.get(key)!
      pending.delete(key)
      const result = await fetchRoadGeometry(input, signal)

      if (signal.aborted)
        return

      if (result) {
        const { geometry, distance, duration } = result
        metrics?.set(key, { distance, duration })
        geometries.set(key, geometry)
        const record = { geometry, distance, duration, savedAt: Date.now() }
        void saveRoadGeometry(key, record)
        server?.enqueue(key, record)
      }

      progress(++completed, total)
    }
  }
  finally {
    void server?.flush()
  }
}
