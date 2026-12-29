import type { Events, Overview, PerformanceReport, Report, ReportQuery, Visitors } from '@injurka/trip-contract/admin'
import type { SQL } from 'drizzle-orm'
import { pageSize } from '@injurka/trip-contract/admin'
import { db } from 'db'
import { telemetryEvents as e, users } from 'db/schema'
import { and, between, count, countDistinct, desc, eq, ilike, isNotNull, isNull, max, min, ne, or, sql } from 'drizzle-orm'
import { measureDbQuery } from '~/lib/db-monitoring'
import { telemetryStats } from '../telemetry/recorder'
import { getAdoption } from './adoption'
import { getReleasesReport, getSyncReport } from './diagnostics'
import { getAiReport, getFunnelsReport, getOverviewInsights, getRetentionReport, getTripsReport } from './insights'
import { firstFrame, issues, publicEvent, sessions } from './investigation'
import { getAlertsReport, getIncidentsReport, getInfrastructureReport } from './monitoring'
import { reportPeriod } from './period'
import { getSystemReport } from './system'

type Query<K extends ReportQuery['kind']> = Extract<ReportQuery, { kind: K }>
type Read = Pick<typeof db, 'select'>

const day = sql`(${e.occurredAt} at time zone 'UTC')::date`
const server = ne(e.source, 'client')
const view = eq(e.operation, 'page.view')
const identified = or(isNotNull(e.userId), isNotNull(e.guestId))
const visitors = sql`count(distinct ${e.userId}) + count(distinct ${e.guestId})`.mapWith(Number)

function filtered(condition: SQL) {
  return sql`count(*) filter (where ${condition})`.mapWith(Number)
}

const activity = {
  sessions: sql`count(distinct (${e.userId}, ${e.guestId}, ${e.sessionId}))
    filter (where ${and(identified, isNotNull(e.sessionId))})`.mapWith(Number),
  views: filtered(view),
  requests: filtered(server),
  errors: filtered(eq(e.failed, true)),
}
const audience = {
  users: countDistinct(e.userId),
  guests: countDistinct(e.guestId),
  ...activity,
}
const p95 = sql<number | null>`percentile_disc(0.95) within group (order by ${e.durationMs})`
const iso = (value: string | Date) => new Date(value).toISOString()

async function overview(tx: Read, range: SQL, start: Date, now: Date, hourly: boolean): Promise<Overview> {
  const ready = eq(e.operation, 'app.ready')
  const [totals] = await tx.select({
    ...audience,
    apiErrors: filtered(and(server, eq(e.failed, true))!),
    apiP95: sql<number | null>`${p95} filter (where ${server})`,
    readyP95: sql<number | null>`${p95} filter (where ${ready})`,
    readySamples: filtered(ready),
  }).from(e).where(range)

  const byVisitor = tx.select({
    first: min(day).as('first_day'),
    last: max(day).as('last_day'),
  }).from(e).where(and(range, identified)).groupBy(e.userId, e.guestId).as('by_visitor')
  // The rolling window can span midnight even when the report covers today only.
  const recent = tx.select({ visitors }).from(e).where(between(e.occurredAt, new Date(now.getTime() - 300_000), now))
  const [repeat] = await tx.select({
    returning: filtered(ne(byVisitor.first, byVisitor.last)),
    active: sql`${recent}`.mapWith(Number),
  }).from(byVisitor)

  // Numeric UTC buckets avoid differences between the server and database time zones.
  const interval = hourly ? 3600000 : 86400000
  const bucket = hourly
    ? sql`floor(extract(epoch from ${e.occurredAt}) / 3600)`.mapWith(Number)
    : sql`floor(extract(epoch from ${e.occurredAt}) / 86400)`.mapWith(Number)
  const rows = await tx.select({ bucket, ...audience }).from(e).where(range).groupBy(bucket)
  const lookup = new Map(rows.map(({ bucket, ...values }) => [bucket, values]))
  const trend = []
  for (let t = start.getTime(); t <= now.getTime(); t += interval) {
    const item = lookup.get(t / interval) ?? { users: 0, guests: 0, sessions: 0, views: 0, requests: 0, errors: 0 }
    trend.push({ time: new Date(t).toISOString(), ...item })
  }

  const usage = await tx.select({
    operation: e.operation,
    screen: e.screen,
    hits: count(),
    visitors,
  }).from(e).where(and(range, or(view, eq(e.operation, 'trip.section')))).groupBy(e.operation, e.screen).orderBy(desc(count()), e.screen)
  const platforms = await tx.select({
    platform: sql<string>`coalesce(${e.platform}, 'other')`,
    views: count(),
    visitors,
  }).from(e).where(and(range, view)).groupBy(e.platform).orderBy(desc(count()))
  return { kind: 'overview', totals: { ...totals, ...repeat }, trend, usage, platforms }
}

function groupedVisitors(tx: Read, scope: SQL) {
  return tx.select({
    userId: e.userId,
    guestId: e.guestId,
    name: users.name,
    firstSeen: min(e.occurredAt).mapWith(iso),
    lastSeen: max(e.occurredAt).mapWith(iso),
    activeDays: countDistinct(day),
    ...activity,
  }).from(e).leftJoin(users, eq(users.id, e.userId)).where(scope).groupBy(e.userId, e.guestId, users.name)
}

async function listVisitors(tx: Read, range: SQL, query: Query<'visitors'>, end: Date): Promise<Visitors> {
  const scope = query.audience === 'user' ? isNotNull(e.userId) : query.audience === 'guest' ? isNotNull(e.guestId) : identified
  const pattern = `%${query.search.replaceAll(/[\\%_]/g, '\\$&')}%`
  const matching = query.search
    ? or(
        ilike(users.name, pattern),
        ilike(sql`coalesce(${e.userId}, ${e.guestId})::text`, pattern),
      )
    : undefined
  const order = query.sort === 'recent' ? [] : [desc(activity[query.sort])]
  const recent = new Date(end.getTime() - 300_000)
  const rows = await groupedVisitors(tx, and(range, scope, matching)!)
    .having(query.activeOnly ? sql`max(${e.occurredAt}) >= ${recent.toISOString()}::timestamptz` : undefined)
    .orderBy(...order, desc(max(e.occurredAt)), e.userId, e.guestId)
    .offset((query.page - 1) * pageSize)
    .limit(pageSize + 1)
  return { kind: 'visitors', items: rows.slice(0, pageSize), more: rows.length > pageSize }
}

async function events(tx: Read, range: SQL, query: Query<'events'>): Promise<Events> {
  const actor = query.actor && eq(query.actor.kind === 'user' ? e.userId : e.guestId, query.actor.id)
  const [visitor] = actor ? await groupedVisitors(tx, and(range, actor)!) : []
  const sessions = actor
    ? await tx.select({
        id: sql<string>`${e.sessionId}`,
        firstSeen: min(e.occurredAt).mapWith(iso),
        lastSeen: max(e.occurredAt).mapWith(iso),
        platform: max(e.platform),
        views: activity.views,
        requests: activity.requests,
        errors: activity.errors,
      }).from(e).where(and(range, actor, isNotNull(e.sessionId))).groupBy(e.sessionId).orderBy(desc(max(e.occurredAt)), e.sessionId).limit(10)
    : []
  // Writers can flush out of order. Resolve both sort keys inside the same snapshot.
  const cursor = query.before && tx.select({ time: e.occurredAt, id: e.id }).from(e).where(eq(e.id, query.before))
  const rows = await tx.select().from(e).where(and(
    range,
    actor,
    query.source && eq(e.source, query.source),
    query.release ? eq(e.release, query.release) : undefined,
    query.frame === undefined ? undefined : query.frame === null ? isNull(e.stack) : eq(firstFrame, query.frame),
    query.status === undefined ? undefined : query.status === null ? isNull(e.status) : eq(e.status, query.status),
    query.code === undefined ? undefined : query.code === null ? isNull(e.code) : eq(e.code, query.code),
    query.errors ? eq(e.failed, true) : undefined,
    query.sessionId ? eq(e.sessionId, query.sessionId) : undefined,
    query.operation ? eq(e.operation, query.operation) : undefined,
    query.screen ? eq(e.screen, query.screen) : undefined,
    cursor ? sql`(${e.occurredAt}, ${e.id}) < ${cursor}` : undefined,
  )).orderBy(desc(e.occurredAt), desc(e.id)).limit(pageSize + 1)
  const items = rows.slice(0, pageSize).map(publicEvent)
  return { kind: 'events', items, sessions, visitor: visitor ?? null, more: rows.length > pageSize }
}

async function performanceReport(tx: Read, range: SQL, seconds: number): Promise<PerformanceReport> {
  const operations = await tx.select({
    source: e.source,
    operation: e.operation,
    screen: e.screen,
    hits: count(),
    visitors,
    errors: activity.errors,
    p50: sql<number | null>`percentile_disc(0.5) within group (order by ${e.durationMs})`,
    p95,
    p99: sql<number | null>`percentile_disc(0.99) within group (order by ${e.durationMs})`,
    max: max(e.durationMs),
    bytes: sql`sum(${e.bytes})`.mapWith(Number),
  }).from(e).where(and(range, isNotNull(e.durationMs))).groupBy(e.source, e.operation, e.screen).orderBy(desc(count()), e.operation, e.screen)
  const failures = await tx.select({
    source: e.source,
    operation: e.operation,
    code: e.code,
    status: e.status,
    hits: count(),
    visitors,
    lastSeen: max(e.occurredAt).mapWith(iso),
  }).from(e).where(and(range, eq(e.failed, true))).groupBy(e.source, e.operation, e.code, e.status).orderBy(desc(count()), desc(max(e.occurredAt))).limit(100)
  const [layoutShift] = await tx.select({
    p75: sql<number | null>`percentile_disc(0.75) within group (order by ${e.cls})`,
    hits: count(),
  }).from(e).where(and(range, isNotNull(e.cls)))
  const [network] = await tx.select({
    requests: filtered(server),
    failures: filtered(eq(e.operation, 'network.error')),
    timeouts: filtered(sql`${e.status} in (408, 504) or ${e.code} in ('TIMEOUT', 'timeout')`),
    bytes: sql`coalesce(sum(${e.bytes}), 0)`.mapWith(Number),
  }).from(e).where(range)
  return { kind: 'performance', operations, failures, layoutShift, network: { ...network, rps: network.requests / Math.max(1, seconds) } }
}

export function readReport(query: ReportQuery): Promise<Report> {
  const { start, end, compare, hourly } = reportPeriod(query)
  switch (query.kind) {
    case 'adoption': return getAdoption(start, end)
    case 'system': return getSystemReport(start, end).then(system => ({ ...system, kind: 'system' as const, recorder: telemetryStats() }))
    case 'settings': {
      const { enabled, retentionDays } = telemetryStats()
      return Promise.resolve({ kind: 'settings', enabled, retentionDays })
    }
    case 'sync': return getSyncReport(start, end)
    case 'releases': return getReleasesReport(start, end)
    case 'infrastructure': return getInfrastructureReport(start, end)
    case 'alerts': return getAlertsReport(start, end)
    case 'incidents': return getIncidentsReport(start, end)
    case 'trips': return getTripsReport(start, end)
    case 'funnels': return getFunnelsReport(start, end)
    case 'retention': return getRetentionReport(start, end)
    case 'ai': return getAiReport(start, end)
  }

  const range = between(e.occurredAt, start, end)
  return measureDbQuery('admin_telemetry', 'transaction', () => db.transaction(async (tx): Promise<Report> => {
    switch (query.kind) {
      case 'overview': {
        const report = await overview(tx, range, start, end, hourly)
        report.insights = await getOverviewInsights(start, end, compare.start, compare.end, tx)
        return report
      }
      case 'visitors': return listVisitors(tx, range, query, end)
      case 'performance': return performanceReport(tx, range, (end.getTime() - start.getTime()) / 1000)
      case 'events': return events(tx, range, query)
      case 'issues': return issues(tx, query, range)
      case 'sessions': {
        const actor = query.actor
        const [summary] = actor && !query.sessionId
          ? await groupedVisitors(tx, and(range, eq(actor.kind === 'user' ? e.userId : e.guestId, actor.id))!)
          : []
        return sessions(tx, query, range, start, end, summary)
      }
    }
  }, { accessMode: 'read only', isolationLevel: 'repeatable read' }))
}
