import type { Adoption } from '@injurka/trip-contract/admin'
import { db } from 'db'
import { telemetryEvents as e } from 'db/schema'
import { and, between, count, desc, eq, isNotNull, lt, min, ne, or, sql } from 'drizzle-orm'
import { measureDbQuery } from '~/lib/db-monitoring'

export function getAdoption(start: Date, now: Date): Promise<Adoption> {
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)

  const cutoff = new Date(Math.min(today.getTime(), now.getTime() + 1))
  cutoff.setUTCHours(0, 0, 0, 0)
  return measureDbQuery('admin_adoption', 'transaction', () => db.transaction(async (tx) => {
    // Exclude API-only identities from both sides of the audience share.
    const actor = sql<string>`coalesce('u:' || ${e.userId}, 'g:' || ${e.guestId})`
    const visitors = tx.selectDistinct({ id: actor.as('visitor') })
      .from(e)
      .where(and(
        eq(e.operation, 'page.view'),
        or(isNotNull(e.userId), isNotNull(e.guestId)),
        between(e.occurredAt, start, now),
      ))
      .as('visitors')
    const [{ viewers }] = await tx.select({ viewers: count() }).from(visitors)
    const hits = sql`count(*) filter (where not ${e.failed})`.mapWith(Number)
    const actions = await tx.select({
      operation: e.operation,
      hits,
      users: sql`count(distinct ${e.userId}) filter (where not ${e.failed})`.mapWith(Number),
      guests: sql`count(distinct ${e.guestId}) filter (where not ${e.failed})`.mapWith(Number),
      activeVisitors: sql`count(distinct ${visitors.id}) filter (where not ${e.failed})`.mapWith(Number),
      errors: sql`count(*) filter (where ${e.failed})`.mapWith(Number),
    })
      .from(e)
      .leftJoin(visitors, eq(visitors.id, actor))
      .where(and(ne(e.source, 'client'), between(e.occurredAt, start, now)))
      .groupBy(e.operation)
      .orderBy(desc(hits), e.operation)

    // One row per actor. The first day is relative to the selected period, not registration.
    const day = sql`(${e.occurredAt} at time zone 'UTC')::date`
    const visits = tx.select({
      userId: e.userId,
      guestId: e.guestId,
      first: min(day).as('first_day'),
      days: sql`array_agg(distinct ${day})`.as('visit_days'),
    })
      .from(e)
      .where(and(
        eq(e.operation, 'page.view'),
        or(isNotNull(e.userId), isNotNull(e.guestId)),
        between(e.occurredAt, start, now),
        lt(e.occurredAt, cutoff),
      ))
      .groupBy(e.userId, e.guestId)
      .as('visits')

    // Include empty cohorts and only count exact return days that have fully elapsed.
    const offset = sql<number>`horizon.days`
    const target = sql`${visits.first} + ${offset}`
    const returned = sql`${target} = any(${visits.days})`
    const returns = await tx.select({
      day: offset,
      eligibleUsers: count(visits.userId),
      returnedUsers: sql`count(${visits.userId}) filter (where ${returned})`.mapWith(Number),
      eligibleGuests: count(visits.guestId),
      returnedGuests: sql`count(${visits.guestId}) filter (where ${returned})`.mapWith(Number),
    })
      .from(sql`(values (1), (7), (30)) as horizon(days)`)
      .leftJoin(visits, sql`${target} < ${cutoff.toISOString().slice(0, 10)}::date`)
      .groupBy(offset)
      .orderBy(offset)

    return { kind: 'adoption' as const, actions, returns, viewers }
  }, { accessMode: 'read only', isolationLevel: 'repeatable read' }))
}
