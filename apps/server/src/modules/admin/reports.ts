import type { Actor, Events, Overview, PerformanceReport, Report, ReportQuery, Visitor, Visitors } from '@injurka/trip-contract/admin'
import type { SQL } from 'drizzle-orm'
import { activeSince, pageSize } from '@injurka/trip-contract/admin'
import { db } from 'db'
import { telemetryEvents as e, users } from 'db/schema'
import { and, between, count, countDistinct, desc, eq, ilike, inArray, isNotNull, isNull, max, min, ne, or, sql } from 'drizzle-orm'
import { measureDbQuery } from '~/lib/db-monitoring'
import { telemetryStats } from '../telemetry/recorder'
import { getAdoption } from './adoption'
import { getContent } from './content'
import { getReleasesReport, getSyncReport } from './diagnostics'
import { getAiReport, getFunnelsReport, getOverviewInsights, getRetentionReport, getTripsReport } from './insights'
import { firstFrame, issues, publicEvent, sessions } from './investigation'
import { getAlertsReport, getIncidentsReport, getInfrastructureReport } from './monitoring'
import { reportPeriod } from './period'
import { getSystemReport } from './system'
import { visitorAvatar } from './visitor-avatar'
import { geoPeriod, latestLocations } from './visitor-geography'

type Query<K extends ReportQuery['kind']> = Extract<ReportQuery, { kind: K }>
type Read = Pick<typeof db, 'select' | 'selectDistinctOn'>

const day = sql`(${e.occurredAt} at time zone 'UTC')::date`
const server = ne(e.source, 'client')
const view = eq(e.operation, 'page.view')
const identified = or(isNotNull(e.userId), isNotNull(e.guestId))
const visitors = sql`count(distinct ${e.userId}) + count(distinct ${e.guestId})`.mapWith(Number)

function filtered(condition: SQL) {
  return sql`count(*) filter (where ${condition})`.mapWith(Number)
}

function activityIn(range?: SQL) {
  return {
    sessions: sql`count(distinct (${e.userId}, ${e.guestId}, ${e.sessionId}))
      filter (where ${and(range, identified, isNotNull(e.sessionId))})`.mapWith(Number),
    views: filtered(and(range, view)!),
    requests: filtered(and(range, server)!),
    errors: filtered(and(range, eq(e.failed, true))!),
  }
}
const activity = activityIn()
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
  const recent = tx.select({ visitors }).from(e).where(between(e.occurredAt, activeSince(now), now))
  const [repeat] = await tx.select({
    returning: filtered(ne(byVisitor.first, byVisitor.last)),
    active: sql`${recent}`.mapWith(Number),
  }).from(byVisitor)

  // Numeric UTC buckets avoid differences between the server and database time zones.
  const interval = hourly ? 3600000 : 86400000
  const bucket = hourly
    ? sql`floor(extract(epoch from ${e.occurredAt}) / 3600)`.mapWith(Number)
    : sql`floor(extract(epoch from ${e.occurredAt}) / 86400)`.mapWith(Number)
  const rows = await tx.select({ bucket, ...audience, apiErrors: filtered(and(server, eq(e.failed, true))!) }).from(e).where(range).groupBy(bucket)
  const lookup = new Map(rows.map(({ bucket, ...values }) => [bucket, values]))
  const trend = []
  for (let t = start.getTime(); t <= now.getTime(); t += interval) {
    const item = lookup.get(t / interval) ?? { users: 0, guests: 0, sessions: 0, views: 0, requests: 0, errors: 0, apiErrors: 0 }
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

function groupedVisitors(tx: Read, scope: SQL, period?: SQL) {
  return tx.select({
    userId: e.userId,
    guestId: e.guestId,
    name: users.name,
    avatarUrl: users.avatarUrl,
    firstSeen: period
      ? sql`coalesce(min(${e.occurredAt}) filter (where ${period}), min(${e.occurredAt}))`.mapWith(iso)
      : min(e.occurredAt).mapWith(iso),
    lastSeen: max(e.occurredAt).mapWith(iso),
    activeDays: period ? sql`count(distinct ${day}) filter (where ${period})`.mapWith(Number) : countDistinct(day),
    ...activityIn(period),
  }).from(e).leftJoin(users, eq(users.id, e.userId)).where(scope).groupBy(e.userId, e.guestId, users.id)
}

// Prefer the last navigation. Deferred web vitals may still name the screen from initial load.
async function visitorDetails(tx: Read, range: SQL, geoRange: SQL, rows: Visitor[]): Promise<Visitor[]> {
  if (!rows.length)
    return []
  const accounts = rows.flatMap(row => row.userId ? [row.userId] : [])
  const guests = rows.flatMap(row => row.guestId ? [row.guestId] : [])
  const client = eq(e.source, 'client')
  const navigation = and(client, inArray(e.operation, ['page.view', 'trip.section']), isNotNull(e.screen))!
  const scope = and(range, or(isNotNull(e.platform), geoRange), or(inArray(e.userId, accounts), inArray(e.guestId, guests)))
  const observations = await tx.selectDistinctOn([e.userId, e.guestId], {
    userId: e.userId,
    guestId: e.guestId,
    observedAt: e.occurredAt,
    platform: e.platform,
    os: e.os,
    browser: e.browser,
    release: e.release,
    timeZone: e.timeZone,
    language: e.language,
    screen: sql<string | null>`case when ${navigation} then ${e.screen} end`,
  }).from(e).where(scope).orderBy(e.userId, e.guestId, desc(navigation), desc(client), desc(e.occurredAt), desc(e.id))

  const locations = await latestLocations(tx, geoRange, rows)
  return rows.map((row, i) => {
    const observation = observations.find(item => item.userId === row.userId && item.guestId === row.guestId)
    const avatarUrl = visitorAvatar(row.userId, row.avatarUrl ?? null)
    if (!observation)
      return { ...row, avatarUrl }
    const { userId: _user, guestId: _guest, observedAt, platform, ...context } = observation
    const geo = locations[i]
    return { ...row, avatarUrl, environment: { ...context, platform: platform ?? 'other', geo, observedAt: iso(observedAt) } }
  })
}

async function visitorSummary(tx: Read, range: SQL, geoRange: SQL, actor: Actor) {
  const rows = await groupedVisitors(tx, and(range, eq(actor.kind === 'user' ? e.userId : e.guestId, actor.id))!)
  const [visitor] = await visitorDetails(tx, range, geoRange, rows)
  return visitor
}

async function listVisitors(tx: Read, range: SQL, query: Query<'visitors'>, start: Date, end: Date): Promise<Visitors> {
  const scope = query.audience === 'user' ? isNotNull(e.userId) : query.audience === 'guest' ? isNotNull(e.guestId) : identified
  const pattern = `%${query.search.replaceAll(/[\\%_]/g, '\\$&')}%`
  const matching = query.search
    ? or(
        ilike(users.name, pattern),
        ilike(sql`coalesce(${e.userId}, ${e.guestId})::text`, pattern),
      )
    : undefined
  // Just after midnight, include visitors active yesterday while keeping all
  // counters (and their sort order) scoped to the selected reporting period.
  const recent = activeSince(end)
  const crossesStart = query.activeOnly && recent < start
  const visible = crossesStart ? between(e.occurredAt, recent, end) : range
  const period = crossesStart ? range : undefined
  const order = query.sort === 'recent' ? [] : [desc(activityIn(period)[query.sort])]
  const rows = await groupedVisitors(tx, and(visible, scope, matching)!, period)
    .having(query.activeOnly && !crossesStart ? sql`max(${e.occurredAt}) >= ${recent.toISOString()}::timestamptz` : undefined)
    .orderBy(...order, desc(max(e.occurredAt)), e.userId, e.guestId)
    .offset((query.page - 1) * pageSize)
    .limit(pageSize + 1)
  const geoRange = geoPeriod(crossesStart ? recent : start, end)
  return { kind: 'visitors', items: await visitorDetails(tx, visible, geoRange, rows.slice(0, pageSize)), more: rows.length > pageSize }
}

async function events(tx: Read, range: SQL, geoRange: SQL, query: Query<'events'>): Promise<Events> {
  const actor = query.actor && eq(query.actor.kind === 'user' ? e.userId : e.guestId, query.actor.id)
  const visitor = query.actor ? await visitorSummary(tx, range, geoRange, query.actor) : null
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
    query.platform ? eq(e.platform, query.platform) : undefined,
    query.window ? between(e.occurredAt, new Date(query.window.from), new Date(query.window.to)) : undefined,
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
  const locations = visitor ? await latestLocations(tx, geoRange, sessions.map(({ id }) => ({ id, userId: visitor.userId, guestId: visitor.guestId }))) : []
  return { kind: 'events', items, sessions: sessions.map((row, i) => ({ ...row, geo: locations[i] })), visitor: visitor ?? null, more: rows.length > pageSize }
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
  const uploads = and(eq(e.source, 'http'), inArray(e.operation, ['/api/upload', '/api/upload/multipart/chunk']))
  const [network] = await tx.select({
    requests: filtered(server),
    failures: filtered(eq(e.operation, 'network.error')),
    timeouts: filtered(sql`${e.status} in (408, 504) or ${e.code} in ('TIMEOUT', 'timeout')`),
    bytes: sql`coalesce(sum(${e.bytes}) filter (where ${uploads}), 0)`.mapWith(Number),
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
    case 'releases': return getReleasesReport(start, end, query.platform)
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
      case 'visitors': return listVisitors(tx, range, query, start, end)
      case 'performance': return performanceReport(tx, range, (end.getTime() - start.getTime()) / 1000)
      case 'events': return events(tx, range, geoPeriod(start, end), query)
      case 'issues': return issues(tx, query, range)
      case 'sessions': {
        const actor = query.actor
        if (actor?.kind === 'user' && query.content) {
          const content = await getContent(tx, actor.id, query.content, start, end)
          return { kind: 'sessions', content, items: [], more: false, timeline: [], moreEvents: false }
        }
        const summary = actor && !query.sessionId ? await visitorSummary(tx, range, geoPeriod(start, end), actor) : undefined
        return sessions(tx, query, range, start, end, summary)
      }
    }
  }, { accessMode: 'read only', isolationLevel: 'repeatable read' }))
}
