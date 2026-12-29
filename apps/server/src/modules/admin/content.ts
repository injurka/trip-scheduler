import type { ContentMetrics, ContentPost, ContentQuery, ContentReport, ContentTrip, ContentViewer, TripPopularity } from '@injurka/trip-contract/admin'
import type { db } from 'db'
import type { SQL } from 'drizzle-orm'
import { pageSize } from '@injurka/trip-contract/admin'
import { sections } from '@injurka/trip-contract/telemetry'
import { activities, comments, days, telemetryEvents as e, posts, tripParticipants, trips, users } from 'db/schema'
import { and, between, count, countDistinct, desc, eq, inArray, isNotNull, isNull, max, ne, or, sql } from 'drizzle-orm'

type Read = Pick<typeof db, 'select' | 'selectDistinctOn'>
type Item = ContentTrip | ContentPost
type RankedItem = ContentMetrics & Pick<Item, 'id' | 'title' | 'status' | 'createdAt'>

const dayLimit = 100
const iso = (value: string | Date) => new Date(value).toISOString()
const screens = { profile: 'user-profile', trips: 'trip-info', posts: 'post-details' }
// Count the joined event ID so a publication with no views still gets a real zero.
const metrics = {
  views: count(e.id),
  users: countDistinct(e.userId),
  guests: countDistinct(e.guestId),
  lastSeen: max(e.occurredAt).mapWith(iso),
}

function audience(scope: ContentQuery['scope'], owner: string) {
  if (scope === 'owner')
    return eq(e.userId, owner)
  // Guests and accounts use different namespaces, even if their UUIDs coincide.
  return or(isNotNull(e.guestId), scope === 'all' ? isNotNull(e.userId) : ne(e.userId, owner))
}

async function viewers(tx: Read, scope: SQL, page: number) {
  // Select the session of the last opening by occurrence time. Offline delivery
  // can give a larger event ID to an earlier opening by this same visitor.
  const partition = sql`partition by ${e.userId}, ${e.guestId}`
  const latest = tx.selectDistinctOn([e.userId, e.guestId], {
    id: e.id,
    userId: e.userId,
    guestId: e.guestId,
    sessionId: e.sessionId,
    lastSeen: e.occurredAt,
    firstSeen: sql`min(${e.occurredAt}) over (${partition})`.mapWith(iso).as('first_seen'),
    views: sql`count(*) over (${partition})`.mapWith(Number).as('views'),
  }).from(e).where(scope).orderBy(e.userId, e.guestId, desc(e.occurredAt), desc(e.id)).as('latest')
  const rows = await tx.select({
    userId: latest.userId,
    guestId: latest.guestId,
    name: users.name,
    sessionId: latest.sessionId,
    firstSeen: latest.firstSeen,
    lastSeen: latest.lastSeen,
    views: latest.views,
  }).from(latest).leftJoin(users, eq(users.id, latest.userId)).orderBy(desc(latest.lastSeen), desc(latest.id)).offset((page - 1) * pageSize).limit(pageSize + 1)

  const viewers: ContentViewer[] = rows.slice(0, pageSize).map(({ userId, guestId, lastSeen, ...row }) => ({
    ...row,
    actor: userId ? { kind: 'user', id: userId } : { kind: 'guest', id: guestId! },
    lastSeen: lastSeen.toISOString(),
  }))
  return { viewers, more: rows.length > pageSize }
}

// Read product counters only for the current page, independently of the view
// joins. Joining comments, days or participants directly would multiply views.
async function postDetails(tx: Read, rows: RankedItem[]): Promise<ContentPost[]> {
  const values = await tx.select({
    id: posts.id,
    likes: posts.likesCount,
    saves: posts.savesCount,
    comments: count(comments.id),
  }).from(posts).leftJoin(comments, and(eq(comments.parentId, posts.id), eq(comments.parentType, 'post'))).where(inArray(posts.id, rows.map(row => row.id))).groupBy(posts.id)
  const details = new Map(values.map(row => [row.id, row]))
  return rows.map(row => ({ kind: 'post', ...row, ...details.get(row.id)! }))
}

async function tripDetails(tx: Read, rows: RankedItem[], owner: string): Promise<ContentTrip[]> {
  const ids = rows.map(row => row.id)
  const values = await tx.select({
    id: trips.id,
    visibility: trips.visibility,
    days: countDistinct(days.id),
    activities: count(activities.id),
  }).from(trips).leftJoin(days, eq(days.tripId, trips.id)).leftJoin(activities, eq(activities.dayId, days.id)).where(inArray(trips.id, ids)).groupBy(trips.id)
  const members = await tx.select({
    id: tripParticipants.tripId,
    participants: count(),
  }).from(tripParticipants).where(and(inArray(tripParticipants.tripId, ids), ne(tripParticipants.userId, owner))).groupBy(tripParticipants.tripId)
  const details = new Map(values.map(row => [row.id, row]))
  const participants = new Map(members.map(row => [row.id, row.participants]))
  return rows.map(row => ({ kind: 'trip', ...row, ...details.get(row.id)!, participants: participants.get(row.id) ?? 0 }))
}

async function tripPopularity(tx: Read, trip: ContentTrip, scope: SQL): Promise<TripPopularity> {
  const section = and(scope, eq(e.operation, 'content.section'), eq(e.contentId, trip.id))
  const ranking = await tx.select({ screen: sql<string>`${e.screen}`, ...metrics }).from(e).leftJoin(days, and(eq(days.id, e.dayId), eq(days.tripId, e.contentId))).where(and(section, inArray(e.screen, sections), or(
    and(eq(e.screen, 'day'), isNotNull(days.id)),
    and(ne(e.screen, 'day'), isNull(e.dayId)),
  ))).groupBy(e.screen).orderBy(desc(metrics.views), e.screen)

  // Number all current days chronologically before applying popularity order
  // and the limit. The dates and titles of private days stay in PostgreSQL.
  const visible = trip.visibility === 'public'
  const unique = sql`${metrics.users} + ${metrics.guests}`
  // A section can be opened directly, without a recorded visit to the trip.
  // Intersect first, otherwise the fraction could include unrelated viewers.
  const identity = sql<string>`coalesce('u:' || ${e.userId}, 'g:' || ${e.guestId})`
  const audience = tx.select({ id: identity.as('viewer') }).from(e).where(and(scope, eq(e.operation, 'content.view'), eq(e.screen, 'trip-info'), eq(e.contentId, trip.id), isNull(e.dayId))).groupBy(e.userId, e.guestId).as('trip_viewers')
  const top = (byVisitors: boolean) => tx.select({
    id: days.id,
    tripViewers: countDistinct(audience.id),
    number: sql`row_number() over (order by ${days.date}, ${days.createdAt}, ${days.id})`.mapWith(Number),
    date: visible ? days.date : sql<null>`null`,
    title: visible ? days.title : sql<string>`''`,
    ...metrics,
  }).from(days).leftJoin(e, and(section, eq(e.screen, 'day'), eq(e.dayId, days.id))).leftJoin(audience, eq(identity, audience.id)).where(eq(days.tripId, trip.id)).groupBy(days.id).orderBy(desc(byVisitors ? unique : metrics.views), desc(byVisitors ? metrics.views : unique), days.date, days.createdAt, days.id).limit(dayLimit)

  const page = await top(false)
  // A widely read day may be absent from the most frequently opened days.
  const byVisitors = trip.days > dayLimit ? await top(true) : undefined
  const ids = [...new Set([...page, ...byVisitors ?? []].map(row => row.id))]
  const totals = ids.length
    ? await tx.select({ id: activities.dayId, total: count() }).from(activities).where(inArray(activities.dayId, ids)).groupBy(activities.dayId)
    : []
  const counts = new Map(totals.map(row => [row.id, row.total]))
  const withActivities = (row: typeof page[number]) => ({ ...row, activities: counts.get(row.id) ?? 0 })
  return {
    sections: ranking,
    days: page.map(withActivities),
    daysByVisitors: byVisitors?.map(withActivities),
    moreDays: trip.days > dayLimit,
  }
}

// Called inside the measured, repeatable-read admin report transaction.
export async function getContent(tx: Read, userId: string, query: ContentQuery, start: Date, end: Date): Promise<ContentReport> {
  const [owner] = await tx.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, userId))
  const empty: ContentReport = {
    owner: owner ?? null,
    totals: { views: 0, users: 0, guests: 0, lastSeen: null },
    count: 0,
    items: [],
    viewers: [],
    more: false,
  }
  if (!owner)
    return empty

  const scope = and(eq(e.source, 'client'), eq(e.failed, false), between(e.occurredAt, start, end), audience(query.scope, owner.id))!
  const view = and(scope, eq(e.operation, 'content.view'), eq(e.screen, screens[query.tab]), isNull(e.dayId))
  if (query.tab === 'profile') {
    const profile = and(view, eq(e.contentId, owner.id))!
    const [totals] = await tx.select(metrics).from(e).where(profile)
    return { ...empty, count: 1, totals, ...await viewers(tx, profile, query.page) }
  }

  const table = query.tab === 'trips' ? trips : posts
  const owned = eq(table.userId, owner.id)
  const match = and(eq(e.contentId, table.id), view)
  const isPublic = query.tab === 'trips' ? eq(trips.visibility, 'public') : eq(posts.status, 'completed')
  const ranked = await tx.select({
    id: table.id,
    title: sql<string>`case when ${isPublic} then ${table.title} else '' end`,
    status: table.status,
    createdAt: table.createdAt,
    ...metrics,
  }).from(table).leftJoin(e, match).where(and(owned, query.id ? eq(table.id, query.id) : undefined)).groupBy(table.id).orderBy(desc(metrics.views), desc(table.createdAt), table.id).offset(query.id ? 0 : (query.page - 1) * pageSize).limit(query.id ? 1 : pageSize + 1)

  const rows = ranked.slice(0, pageSize).map(row => ({ ...row, createdAt: row.createdAt.toISOString() }))
  const items = !rows.length ? [] : query.tab === 'trips' ? await tripDetails(tx, rows, owner.id) : await postDetails(tx, rows)
  if (query.id) {
    const [{ total }] = await tx.select({ total: count() }).from(table).where(owned)
    const [selected] = items
    if (!selected)
      return { ...empty, count: total }

    const { views, users, guests, lastSeen } = selected
    return {
      ...empty,
      count: total,
      selected,
      totals: { views, users, guests, lastSeen },
      ...await viewers(tx, and(view, eq(e.contentId, selected.id))!, query.page),
      ...selected.kind === 'trip' && { popularity: await tripPopularity(tx, selected, scope) },
    }
  }

  // Deduplicate each audience across the whole author's catalogue, not per
  // item or per page. The view period never constrains the publication date.
  const [{ total, ...totals }] = await tx.select({ total: countDistinct(table.id), ...metrics })
    .from(table)
    .leftJoin(e, match)
    .where(owned)
  return { ...empty, count: total, totals, items, more: ranked.length > pageSize }
}
