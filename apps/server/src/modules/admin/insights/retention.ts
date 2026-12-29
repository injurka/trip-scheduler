import type { RetentionReport } from '@injurka/trip-contract/admin'
import { telemetryEvents as e } from 'db/schema'
import { and, count, eq, lte, min, sql } from 'drizzle-orm'
import { dateKey, identified, midnight, readInsights } from './shared'

export function getRetentionReport(start: Date, end: Date): Promise<RetentionReport> {
  return readInsights('retention', async (tx) => {
    const horizons = [1, 3, 7, 14, 30]
    const today = dateKey(midnight(new Date()))
    const day = sql`(${e.occurredAt} at time zone 'UTC')::date`
    // The cohort is defined by the first retained view, including the history
    // before start. A selected cohort can have a return day after end.
    const visits = tx.select({
      user: e.userId,
      guest: e.guestId,
      first: min(day).as('first_day'),
      days: sql`array_agg(distinct ${day})`.as('visit_days'),
    }).from(e).where(and(identified, eq(e.operation, 'page.view'), lte(e.occurredAt, new Date()))).groupBy(e.userId, e.guestId).having(sql`min(${day}) between ${dateKey(start)}::date and ${dateKey(end)}::date`).as('visits')
    const offset = sql`horizon.days`.mapWith(Number)
    const target = sql`${visits.first} + ${offset}`
    const returned = (id: typeof visits.user | typeof visits.guest) => sql`case when ${target} < ${today}::date
      then count(${id}) filter (where ${target} = any(${visits.days})) end`.mapWith(Number)
    const rows = await tx.select({
      date: sql<string>`to_char(${visits.first}, 'YYYY-MM-DD')`,
      users: count(visits.user),
      guests: count(visits.guest),
      returnedUsers: returned(visits.user),
      returnedGuests: returned(visits.guest),
    }).from(visits).crossJoin(sql`unnest(array[${sql.join(horizons.map(n => sql`${n}::int`), sql`, `)}]) as horizon(days)`).groupBy(visits.first, offset).orderBy(visits.first, offset)

    const cohorts: RetentionReport['cohorts'] = []
    for (const row of rows) {
      if (cohorts.at(-1)?.date !== row.date)
        cohorts.push({ date: row.date, users: row.users, guests: row.guests, returns: [] })
      cohorts.at(-1)!.returns.push(row.returnedUsers === null ? null : { users: row.returnedUsers, guests: row.returnedGuests })
    }
    return { kind: 'retention', horizons, cohorts }
  })
}
