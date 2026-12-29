import type { TripsReport } from '@injurka/trip-contract/admin'
import type { SQL } from 'drizzle-orm'
import type { Read } from './shared'
import { activities, days, telemetryEvents as e, tripParticipants, trips } from 'db/schema'
import { and, between, count, countDistinct, eq, exists, gt, isNotNull, isNull, ne, sql } from 'drizzle-orm'
import { telemetryStats } from '../../telemetry/recorder'
import { countWhere, dayMs, readInsights } from './shared'

async function activation(tx: Read, range: SQL) {
  const now = new Date()
  const cutoff = new Date(now.getTime() - telemetryStats().retentionDays * dayMs)
  // Keep the activity and the return on the same trip. Existing activities
  // with no timestamp are evidence of incomplete history, not a failed step.
  const cohort = tx
    .select({
      id: trips.id,
      owner: trips.userId,
      source: trips.creationSource,
      created: trips.createdAt,
      deadline: sql<Date>`${trips.createdAt} + interval '168 hours'`.as('deadline'),
      first: sql<Date | null>`min(${activities.createdAt})`.as('first_activity'),
      undated: countWhere(and(isNotNull(activities.id), isNull(activities.createdAt))!).as('undated'),
    })
    .from(trips)
    .leftJoin(days, eq(days.tripId, trips.id))
    .leftJoin(activities, eq(activities.dayId, days.id))
    .where(range)
    .groupBy(trips.id)
    .as('cohort')
  const mature = sql`${cohort.deadline} <= ${now.toISOString()}::timestamptz`
  const measured = sql`${cohort.created} >= ${cutoff.toISOString()}::timestamptz and ${cohort.undated} = 0`
  const eligibleDay = and(measured, sql`${cohort.created} + interval '24 hours' <= ${now.toISOString()}::timestamptz`)!
  const eligible = and(mature, measured)!
  const planned = and(eligible, sql`${cohort.first} between ${cohort.created} and ${cohort.deadline}`)!
  const opened = tx.select({ id: e.id }).from(e).where(and(
    eq(e.contentId, cohort.id),
    eq(e.userId, cohort.owner),
    eq(e.source, 'client'),
    eq(e.failed, false),
    eq(e.operation, 'content.view'),
    eq(e.screen, 'trip-info'),
    isNull(e.dayId),
    gt(e.occurredAt, cohort.first),
    sql`${e.occurredAt} <= ${cohort.deadline}
      and (${e.occurredAt} at time zone 'UTC')::date > (${cohort.created} at time zone 'UTC')::date`,
  ))
  const rows = await tx.select({
    source: cohort.source,
    eligible: countWhere(eligible),
    eligibleDay: countWhere(eligibleDay),
    withActivityDay: countWhere(and(eligibleDay, sql`${cohort.first} between ${cohort.created} and ${cohort.created} + interval '24 hours'`)!),
    withActivity: countWhere(planned),
    returned: countWhere(and(planned, exists(opened))!),
    immature: countWhere(sql`not (${mature})`),
    unknown: countWhere(sql`${mature} and not (${measured})`),
  }).from(cohort).groupBy(cohort.source).orderBy(cohort.source)
  return rows.map(row => ({ ...row, source: row.source ?? 'unknown' as const }))
}

export function getTripsReport(start: Date, end: Date): Promise<TripsReport> {
  const range = between(trips.createdAt, start, end)
  return readInsights('trips', async (tx) => {
    const contributors = tx.select({ id: tripParticipants.userId }).from(tripParticipants).where(and(eq(tripParticipants.tripId, trips.id), ne(tripParticipants.userId, trips.userId)))
    const [totals] = await tx.select({
      total: count(),
      authors: countDistinct(trips.userId),
      shared: countWhere(exists(contributors)),
      published: countWhere(eq(trips.visibility, 'public')),
    }).from(trips).where(range)

    const countStatus = (status: typeof trips.$inferSelect.status) =>
      sql`count(distinct ${trips.id}) filter (where ${eq(trips.status, status)})`.mapWith(Number)
    const groups = await tx.select({
      source: trips.creationSource,
      count: countDistinct(trips.id),
      draft: countStatus('draft'),
      planned: countStatus('planned'),
      completed: countStatus('completed'),
      authors: countDistinct(trips.userId),
      days: countDistinct(days.id),
      activities: count(activities.id),
    }).from(trips).leftJoin(days, eq(days.tripId, trips.id)).leftJoin(activities, eq(activities.dayId, days.id)).where(range).groupBy(trips.creationSource)

    const sources = (['manual', 'import', 'ai', 'unknown'] as const).map((source) => {
      const row = groups.find(group => (group.source ?? 'unknown') === source)
      return row
        ? { ...row, source }
        : { source, count: 0, authors: 0, draft: 0, planned: 0, completed: 0, days: 0, activities: 0 }
    })
    return { kind: 'trips', ...totals, sources, activation: await activation(tx, range) }
  })
}
