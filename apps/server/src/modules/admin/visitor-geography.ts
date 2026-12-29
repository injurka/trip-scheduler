import type { VisitorGeo, VisitorProfile } from '@injurka/trip-contract/admin'
import type { db } from 'db'
import type { SQL } from 'drizzle-orm'
import { telemetryEvents as e } from 'db/schema'
import { and, between, desc, eq, isNotNull, max, min, or, sql } from 'drizzle-orm'
import { visitorCenters } from './visitor-centers'

type Read = Pick<typeof db, 'select' | 'selectDistinctOn'>
type Subject = Pick<typeof e.$inferSelect, 'userId' | 'guestId'> & { id?: string }
const historyLimit = 200

// GeoIP describes the network at receipt. Don't put a later offline upload on
// yesterday's map, or attribute it to a session outside the selected period.
export function geoPeriod(start: Date, end: Date) {
  return and(between(e.occurredAt, start, end), between(e.createdAt, start, end), isNotNull(e.geoCountryCode))!
}

// Fetch one whole observation per visitor or session on the page. A session
// identifier alone cannot distinguish the two actors on either side of login.
export async function latestLocations(tx: Read, period: SQL, subjects: Subject[]): Promise<(VisitorGeo | null)[]> {
  if (!subjects.length)
    return []
  const sessions = subjects[0].id !== undefined
  const group = sessions ? [e.userId, e.guestId, e.sessionId] : [e.userId, e.guestId]
  const scope = or(...subjects.map(row => and(
    row.userId ? eq(e.userId, row.userId) : eq(e.guestId, row.guestId!),
    row.id ? eq(e.sessionId, row.id) : undefined,
  )))
  const rows = await tx.selectDistinctOn(group, {
    userId: e.userId,
    guestId: e.guestId,
    sessionId: e.sessionId,
    countryCode: e.geoCountryCode,
    city: e.geoCity,
    observedAt: e.createdAt,
  }).from(e).where(and(period, scope)).orderBy(...group, desc(e.createdAt), desc(e.id))
  return subjects.map(({ userId, guestId, id }) => {
    const row = rows.find(item => item.userId === userId && item.guestId === guestId && (!sessions || item.sessionId === id))
    return row?.countryCode ? { countryCode: row.countryCode, city: row.city, observedAt: row.observedAt.toISOString() } : null
  })
}

export async function visitorGeography(tx: Read, scope: SQL): Promise<NonNullable<VisitorProfile['geography']>> {
  const order = sql`${e.createdAt} desc, ${e.id} desc`
  // The difference is constant within a run of the same place. A return to a
  // previous city starts a new run, even if it happens in the same session.
  const observations = tx.select({
    countryCode: e.geoCountryCode,
    city: e.geoCity,
    time: e.createdAt,
    position: sql<number>`row_number() over (order by ${order})`.as('position'),
    localPosition: sql<number>`row_number() over (partition by ${e.geoCountryCode}, ${e.geoCity} order by ${order})`.as('local_position'),
  }).from(e).where(scope).as('observations')
  const runs = await tx.select({
    countryCode: observations.countryCode,
    city: observations.city,
    firstSeen: min(observations.time),
    observedAt: max(observations.time),
  }).from(observations).groupBy(observations.countryCode, observations.city, sql`${observations.position} - ${observations.localPosition}`).orderBy(sql`min(${observations.position})`).limit(historyLimit + 1)

  const places = runs.slice(0, historyLimit).map(row => ({
    countryCode: row.countryCode!,
    city: row.city,
    firstSeen: row.firstSeen!.toISOString(),
    observedAt: row.observedAt!.toISOString(),
  }))
  const centers = await visitorCenters(tx, places)
  return { history: places.map((place, i) => ({ ...place, center: centers[i] })), more: runs.length > historyLimit }
}
