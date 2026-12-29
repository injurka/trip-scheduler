import type { OverviewInsights } from '@injurka/trip-contract/admin'
import type { Read } from './shared'
import { telemetryEvents as e, trips, users } from 'db/schema'
import { and, between, count, desc, eq, isNotNull, max, ne, sql } from 'drizzle-orm'
import { telemetryStats } from '../../telemetry/recorder'
import { countWhere, dayMs, identified, iso, midnight, readInsights, visitors } from './shared'

const readyP95 = sql<number | null>`percentile_disc(0.95) within group (order by ${e.durationMs})
  filter (where ${e.operation} = 'app.ready')`

async function audience(tx: Read, end: Date) {
  const today = midnight(end).getTime()
  const since = (days: number) => new Date(today - (days - 1) * dayMs)
  const active = (days: number) => sql`count(distinct (${e.userId}, ${e.guestId}))
    filter (where ${e.occurredAt} >= ${since(days).toISOString()}::timestamptz)`.mapWith(Number)
  const [row] = await tx.select({ dau: active(1), wau: active(7), mau: active(30) })
    .from(e)
    .where(and(between(e.occurredAt, since(30), end), identified, eq(e.operation, 'page.view')))
  return row
}

// Bucket a session by its first observed event *inside* the period. Single-event
// sessions have duration zero. Do not average the bucket averages.
async function sessions(tx: Read, start: Date, end: Date, hourly: boolean) {
  const visits = tx.select({
    bucket: (hourly
      ? sql`floor(extract(epoch from min(${e.occurredAt})) / 3600)`
      : sql`floor(extract(epoch from min(${e.occurredAt})) / 86400)`).mapWith(Number).as('bucket'),
    elapsed: sql`extract(epoch from max(${e.occurredAt}) - min(${e.occurredAt})) * 1000`.as('elapsed'),
  }).from(e).where(and(between(e.occurredAt, start, end), identified, isNotNull(e.sessionId))).groupBy(e.userId, e.guestId, e.sessionId).as('visits')

  const rows = await tx.select({
    bucket: visits.bucket,
    total: sql`sum(${visits.elapsed})`.mapWith(Number),
    count: count(),
  }).from(visits).groupBy(visits.bucket)
  const total = rows.reduce((acc, row) => acc + row.total, 0)
  const n = rows.reduce((acc, row) => acc + row.count, 0)
  return {
    sessionMs: n ? total / n : null,
    byTime: new Map(rows.map(row => [row.bucket, row.total / row.count])),
  }
}

async function collect(tx: Read, start: Date, end: Date, compareStart: Date, compareEnd: Date): Promise<OverviewInsights> {
  const range = between(e.occurredAt, start, end)
  const hourly = midnight(start).getTime() === midnight(end).getTime()
  const step = hourly ? 3_600_000 : dayMs
  const bucketFor = (column: typeof e.occurredAt | typeof users.createdAt | typeof trips.createdAt) => (hourly
    ? sql`floor(extract(epoch from ${column}) / 3600)`
    : sql`floor(extract(epoch from ${column}) / 86400)`).mapWith(Number)

  const [comparison] = await tx.select({
    visitors,
    views: countWhere(eq(e.operation, 'page.view')),
    requests: countWhere(ne(e.source, 'client')),
    errors: countWhere(eq(e.failed, true)),
    readyP95,
  }).from(e).where(between(e.occurredAt, compareStart, compareEnd))

  const currentSessions = await sessions(tx, start, end, hourly)
  const prevSessions = await sessions(tx, compareStart, compareEnd, false)
  const audienceNow = await audience(tx, end)
  const audienceThen = await audience(tx, compareEnd)
  const previous = async (table: typeof users | typeof trips) => {
    const [row] = await tx.select({ count: count() }).from(table).where(between(table.createdAt, compareStart, compareEnd))
    return row.count
  }
  const created = async (table: typeof users | typeof trips) => {
    const bucket = bucketFor(table.createdAt)
    const rows = await tx.select({ bucket, value: count() }).from(table).where(between(table.createdAt, start, end)).groupBy(bucket)
    return {
      total: rows.reduce((total, row) => total + row.value, 0),
      byTime: new Map(rows.map(row => [row.bucket, row.value])),
    }
  }
  const registrations = await created(users)
  const newTrips = await created(trips)
  const bucket = bucketFor(e.occurredAt)
  const launches = await tx.select({ bucket, readyP95 }).from(e).where(and(range, eq(e.operation, 'app.ready'))).groupBy(bucket)
  const byTime = new Map(launches.map(row => [row.bucket, row.readyP95]))
  const trend = []
  for (let t = start.getTime(); t <= end.getTime(); t += step) {
    const key = Math.floor(t / step)
    trend.push({
      time: new Date(t).toISOString(),
      registrations: registrations.byTime.get(key) ?? 0,
      trips: newTrips.byTime.get(key) ?? 0,
      sessionMs: currentSessions.byTime.get(key) ?? null,
      readyP95: byTime.get(key) ?? null,
    })
  }
  const weekday = sql`extract(isodow from ${e.occurredAt} at time zone 'UTC')`.mapWith(Number)
  const hour = sql`extract(hour from ${e.occurredAt} at time zone 'UTC')`.mapWith(Number)
  const heatmap = await tx.select({ weekday, hour, views: count() }).from(e).where(and(range, eq(e.operation, 'page.view'))).groupBy(weekday, hour).orderBy(weekday, hour)
  const problems = await tx.select({
    source: e.source,
    operation: e.operation,
    hits: count(),
    visitors,
    lastSeen: max(e.occurredAt).mapWith(iso),
  }).from(e).where(and(range, eq(e.failed, true))).groupBy(e.source, e.operation).orderBy(desc(count()), desc(max(e.occurredAt)), e.operation).limit(5)

  return {
    telemetryCutoff: iso(new Date(Date.now() - telemetryStats().retentionDays * dayMs)),
    start: iso(start),
    end: iso(end),
    compareStart: iso(compareStart),
    compareEnd: iso(compareEnd),
    ...audienceNow,
    sessionMs: currentSessions.sessionMs,
    registrations: registrations.total,
    trips: newTrips.total,
    previous: {
      ...comparison,
      ...audienceThen,
      sessionMs: prevSessions.sessionMs,
      registrations: await previous(users),
      trips: await previous(trips),
    },
    trend,
    heatmap,
    problems,
  }
}

export function getOverviewInsights(start: Date, end: Date, compareStart: Date, compareEnd: Date, tx?: Read) {
  return tx
    ? collect(tx, start, end, compareStart, compareEnd)
    : readInsights('overview', reader => collect(reader, start, end, compareStart, compareEnd))
}
