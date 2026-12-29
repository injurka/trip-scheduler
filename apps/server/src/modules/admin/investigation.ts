import type { Actor, EventRow, IssueCommand, IssuesReport, ReportQuery, SessionsReport, Visitor, VisitorProfile } from '@injurka/trip-contract/admin'
import type { SQL } from 'drizzle-orm'
import { pageSize } from '@injurka/trip-contract/admin'
import { db } from 'db'
import { activities, adminIssues, days, telemetryEvents as e, llmTokenUsage, posts, tripParticipants, trips, users } from 'db/schema'
import { and, asc, count, countDistinct, desc, eq, ilike, inArray, isNotNull, max, sql } from 'drizzle-orm'
import { measureDbQuery } from '~/lib/db-monitoring'
import { geoPeriod, latestLocations, visitorGeography } from './visitor-geography'

type Read = Pick<typeof db, 'select' | 'selectDistinctOn'>
type Query<K extends ReportQuery['kind']> = Extract<ReportQuery, { kind: K }>
type Row = typeof e.$inferSelect
const iso = (value: string | Date) => new Date(value).toISOString()
const day = sql<string>`to_char(${e.occurredAt} at time zone 'UTC', 'YYYY-MM-DD')`
const errors = sql`count(*) filter (where ${e.failed})`.mapWith(Number)
const views = sql`count(*) filter (where ${e.operation} = 'page.view')`.mapWith(Number)
const first = sql`min(${e.occurredAt})`.mapWith(iso)
const last = sql`max(${e.occurredAt})`.mapWith(iso)
const environment = { platform: e.platform, os: e.os, browser: e.browser, release: e.release }

function identity(row: Pick<Row, 'userId' | 'guestId'>): Actor | undefined {
  if (row.userId)
    return { kind: 'user', id: row.userId }
  if (row.guestId)
    return { kind: 'guest', id: row.guestId }
}

export function publicEvent(row: Row): EventRow {
  const {
    linkedUserId: _linked,
    deviceId: _device,
    clientEventId: _client,
    contentId: _content,
    dayId: _day,
    timeZone: _zone,
    language: _language,
    geoCountryCode: _country,
    geoCity: _city,
    ...item
  } = row
  return { ...item, occurredAt: iso(row.occurredAt), createdAt: iso(row.createdAt), lastSyncAt: row.lastSyncAt?.toISOString() ?? null }
}

function byActor(actor: Actor) {
  return eq(actor.kind === 'user' ? e.userId : e.guestId, actor.id)
}

async function accountStats(tx: Read, userId: string, start: Date, end: Date) {
  const owned = eq(trips.userId, userId)
  const [user] = await tx.select({ storageBytes: users.currentStorageBytes, registeredAt: users.createdAt }).from(users).where(eq(users.id, userId))
  if (!user)
    return { account: null, registeredAt: null }
  const postCount = tx.select({ total: count() }).from(posts).where(eq(posts.userId, userId))
  const [tripsTotal] = await tx.select({ trips: count(), posts: sql`${postCount}`.mapWith(Number) }).from(trips).where(owned)
  const [activityTotal] = await tx.select({ activities: count() }).from(trips).innerJoin(days, eq(days.tripId, trips.id)).innerJoin(activities, eq(activities.dayId, days.id)).where(owned)
  const [members] = await tx.select({ participants: countDistinct(tripParticipants.userId) }).from(trips).innerJoin(tripParticipants, eq(tripParticipants.tripId, trips.id)).where(and(owned, sql`${tripParticipants.userId} <> ${trips.userId}`))
  const [usage] = await tx.select({
    aiRequests: count(),
    tokens: sql`coalesce(sum(${llmTokenUsage.inputTokens}::bigint + ${llmTokenUsage.outputTokens}), 0)`.mapWith(Number),
  }).from(llmTokenUsage).where(and(eq(llmTokenUsage.userId, userId), sql`${llmTokenUsage.createdAt} between ${start.toISOString()} and ${end.toISOString()}`))
  return { registeredAt: user.registeredAt?.toISOString() ?? null, account: { storageBytes: user.storageBytes, ...tripsTotal, ...activityTotal, ...members, ...usage } }
}

async function profile(tx: Read, actor: Actor, range: SQL, start: Date, end: Date, summary: Visitor): Promise<VisitorProfile> {
  const scope = and(range, byActor(actor))
  const [lifetime] = await tx.select({ first, last }).from(e).where(byActor(actor))
  const activity = await tx.select({ day, errors, views, events: count() }).from(e).where(scope).groupBy(day).orderBy(desc(day))
  const devices = await tx.select({ ...environment, last }).from(e).where(and(scope, isNotNull(e.platform))).groupBy(...Object.values(environment)).orderBy(desc(max(e.occurredAt))).limit(30)
  const failures = await tx.select({ operation: e.operation, code: e.code, hits: count() }).from(e).where(and(scope, eq(e.failed, true))).groupBy(e.operation, e.code).orderBy(desc(count())).limit(15)
  // A verified login links only the individual preceding guest session.
  const logins = await tx.select({ user: e.linkedUserId, guest: e.guestId, session: e.sessionId, time: e.occurredAt })
    .from(e)
    .where(and(range, isNotNull(e.linkedUserId), isNotNull(e.guestId), isNotNull(e.sessionId), actor.kind === 'guest' ? eq(e.guestId, actor.id) : eq(e.linkedUserId, actor.id)))
    .orderBy(desc(e.occurredAt))
    .limit(25)
  const links: VisitorProfile['links'] = logins.map(row => ({
    actor: actor.kind === 'guest' ? { kind: 'user', id: row.user! } : { kind: 'guest', id: row.guest! },
    time: iso(row.time),
    sessionId: row.session!,
  }))
  const product = actor.kind === 'user' ? await accountStats(tx, actor.id, start, end) : { registeredAt: null, account: null }
  const geography = summary.environment?.geo
    ? await visitorGeography(tx, and(geoPeriod(start, end), byActor(actor))!)
    : undefined
  return { summary, ...lifetime, ...product, devices, activity, links, failures, geography }
}

export async function sessions(tx: Read, query: Query<'sessions'>, range: SQL, start: Date, end: Date, summary?: Visitor): Promise<SessionsReport> {
  const scope = and(range, query.actor && byActor(query.actor), isNotNull(e.sessionId), sql`(${e.userId} is not null or ${e.guestId} is not null)`, query.sessionId ? eq(e.sessionId, query.sessionId) : undefined)
  const rows = await tx.select({
    id: sql<string>`${e.sessionId}`,
    userId: e.userId,
    guestId: e.guestId,
    name: users.name,
    first,
    last,
    events: count(),
    views,
    errors,
    platform: max(e.platform),
    os: max(e.os),
    browser: max(e.browser),
    release: max(e.release),
  }).from(e).leftJoin(users, eq(users.id, e.userId)).where(scope).groupBy(e.sessionId, e.userId, e.guestId, users.name).having(query.errors && !query.sessionId ? sql`${errors} > 0` : undefined).orderBy(desc(max(e.occurredAt)), e.sessionId, e.userId, e.guestId).offset((query.page - 1) * pageSize).limit(pageSize + 1)
  const cursor = query.after && tx.select({ time: e.occurredAt, id: e.id }).from(e).where(and(scope, eq(e.id, query.after)))
  const timeline = query.sessionId
    ? await tx.select().from(e).where(and(scope, query.errors ? eq(e.failed, true) : undefined, query.source && eq(e.source, query.source), cursor ? sql`(${e.occurredAt}, ${e.id}) > ${cursor}` : undefined)).orderBy(asc(e.occurredAt), asc(e.id)).limit(101)
    : []
  const items = rows.slice(0, pageSize)
  const locations = await latestLocations(tx, geoPeriod(start, end), items)
  return {
    kind: 'sessions',
    items: items.map((row, i) => ({ ...row, actor: identity(row)!, geo: locations[i] })),
    more: rows.length > pageSize,
    timeline: timeline.slice(0, 100).map(publicEvent),
    moreEvents: timeline.length > 100,
    profile: query.actor && summary && !query.sessionId ? await profile(tx, query.actor, range, start, end, summary) : undefined,
  }
}

// JSON preserves nulls and separators in error codes. Split different client crash locations.
export const firstFrame = sql<string>`split_part(${e.stack}, E'\\n', 1)`
const groupKey = sql<string>`jsonb_build_array(${e.source}, ${e.operation}, ${e.code}, ${e.status}, ${firstFrame})::text`

function matchState(state: Query<'issues'>['state']) {
  if (!state)
    return
  const regression = sql`max(${adminIssues.state}) = 'resolved' and max(${e.id}) > max(${adminIssues.lastEventId})`
  if (state === 'regressed')
    return regression
  return sql`(case when ${regression} then 'new' else coalesce(max(${adminIssues.state}), 'new') end) = ${state}`
}

export async function issues(tx: Read, query: Query<'issues'>, range: SQL): Promise<IssuesReport> {
  const text = query.search?.trim()
  const scope = and(range, eq(e.failed, true), text ? ilike(sql`concat_ws(' ', ${e.operation}, ${e.code}, ${e.status}, ${e.source})`, `%${text.replaceAll(/[\\%_]/g, '\\$&')}%`) : undefined)
  const rows = await tx.select({
    key: groupKey,
    firstSeen: first,
    lastSeen: last,
    eventId: sql`max(${e.id})`.mapWith(Number),
    hits: count(),
    visitors: sql`count(distinct ${e.userId}) + count(distinct ${e.guestId})`.mapWith(Number),
  }).from(e).leftJoin(adminIssues, eq(adminIssues.key, groupKey)).where(scope).groupBy(groupKey).having(matchState(query.state)).orderBy(desc(count()), desc(max(e.id))).limit(pageSize + 1).offset((query.page - 1) * pageSize)
  const chosen = rows.slice(0, pageSize)
  if (!chosen.length)
    return { kind: 'issues', groups: [], more: false }
  const keys = chosen.map(row => row.key)
  const states = await tx.select().from(adminIssues).where(inArray(adminIssues.key, keys))
  const details = and(scope, inArray(groupKey, keys))
  // An offline event can reach us later than a newer crash. The highest ID tracks
  // status changes, while the latest occurrence determines the session to open.
  const samples = await tx.selectDistinctOn([groupKey], {
    key: groupKey,
    source: e.source,
    operation: e.operation,
    status: e.status,
    code: e.code,
    stack: e.stack,
    sessionId: e.sessionId,
    userId: e.userId,
    guestId: e.guestId,
  }).from(e).where(details).orderBy(groupKey, desc(e.occurredAt), desc(e.id))
  const daily = await tx.select({ key: groupKey, date: day, hits: count() }).from(e).where(details).groupBy(groupKey, day).orderBy(day)
  const releases = await tx.select({ key: groupKey, release: e.release, hits: count() }).from(e).where(details).groupBy(groupKey, e.release).orderBy(desc(count())).limit(500)
  return {
    kind: 'issues',
    more: rows.length > pageSize,
    groups: chosen.map(({ key, ...group }) => {
      const row = samples.find(item => item.key === key)!
      const state = states.find(item => item.key === key)
      const regressed = state?.state === 'resolved' && group.eventId > state.lastEventId
      return {
        ...group,
        operation: row.operation,
        source: row.source,
        code: row.code,
        status: row.status,
        lastActor: identity(row),
        sessionId: row.sessionId,
        stack: row.stack,
        state: regressed ? 'new' : state?.state ?? 'new',
        regressed,
        revision: state?.updatedAt.toISOString() ?? null,
        daily: daily.filter(item => item.key === key).map(({ date, hits }) => ({ date, hits })),
        releaseCounts: releases.filter(item => item.key === key).map(({ release, hits }) => ({ release, hits })),
      }
    }),
  }
}

export function setIssue(command: IssueCommand, adminId: string) {
  return measureDbQuery('admin_issues', 'transaction', () => db.transaction(async (tx) => {
    const [error] = await tx.select({ key: groupKey }).from(e).where(and(eq(e.id, command.eventId), eq(e.failed, true)))
    if (!error)
      return false
    const updatedAt = new Date(Math.max(Date.now(), command.revision ? Date.parse(command.revision) + 1 : 0))
    const values = { state: command.state, updatedBy: adminId, updatedAt, lastEventId: command.eventId }
    const result = command.revision
      ? await tx.update(adminIssues).set(values).where(and(eq(adminIssues.key, error.key), eq(adminIssues.updatedAt, new Date(command.revision)))).returning()
      : await tx.insert(adminIssues).values({ ...values, key: error.key }).onConflictDoNothing().returning()
    return result.length > 0
  }))
}
