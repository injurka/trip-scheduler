import type { z } from 'zod'
import type { readRoadCache, writeRoadCache } from './road-cache.schemas'
import { TRPCError } from '@trpc/server'
import { and, eq, gt, inArray, lte } from 'drizzle-orm'
import { db } from '~/../db'
import { roadRouteCache as cache } from '~/../db/schema'
import { measureDbQuery } from '~/lib/db-monitoring'
import { tripRepository } from '~/repositories/trip.repository'

const ttl = 90 * 86400000

async function requireParticipant(tripId: string, userId: string) {
  if (!await tripRepository.hasAccess(tripId, userId))
    throw new TRPCError({ code: 'FORBIDDEN' })
}

export async function getRoadCache(userId: string, { tripId, keys }: z.infer<typeof readRoadCache>) {
  await requireParticipant(tripId, userId)
  const rows = await measureDbQuery('road_route_cache', 'select', () => db.select().from(cache).where(and(eq(cache.tripId, tripId), inArray(cache.key, keys), gt(cache.expiresAt, new Date()))))
  return rows.map(({ key, geometry, distance, duration, expiresAt }) => ({
    key,
    geometry,
    distance,
    duration,
    savedAt: expiresAt.getTime() - ttl,
  }))
}

export async function putRoadCache(userId: string, { tripId, routes }: z.infer<typeof writeRoadCache>) {
  await requireParticipant(tripId, userId)
  const now = Date.now()
  const rows = routes.filter(r => r.savedAt > now - ttl).map(({ savedAt, ...route }) => ({
    tripId,
    ...route,
    expiresAt: new Date(Math.min(savedAt, now) + ttl),
  }))
  if (!rows.length)
    return
  await measureDbQuery('road_route_cache', 'transaction', () => db.transaction(async (tx) => {
    await tx.delete(cache).where(and(eq(cache.tripId, tripId), lte(cache.expiresAt, new Date(now))))
    await tx.insert(cache).values(rows).onConflictDoNothing()
    const excess = tx.select({ key: cache.key }).from(cache).where(eq(cache.tripId, tripId)).orderBy(cache.expiresAt, cache.key).offset(1000)
    await tx.delete(cache).where(and(eq(cache.tripId, tripId), inArray(cache.key, excess)))
  }))
}

export function pruneRoadCache() {
  return measureDbQuery('road_route_cache', 'delete', () => db.delete(cache).where(lte(cache.expiresAt, new Date())))
}
