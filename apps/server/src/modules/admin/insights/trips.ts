import type { TripsReport } from '@injurka/trip-contract/admin'
import { activities, days, tripParticipants, trips } from 'db/schema'
import { and, between, count, countDistinct, eq, exists, ne, sql } from 'drizzle-orm'
import { countWhere, readInsights } from './shared'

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
    return { kind: 'trips', ...totals, sources }
  })
}
