import type { AdminMatch } from '@injurka/trip-contract/admin'
import { db } from 'db'
import { telemetryEvents as events, posts, trips, users } from 'db/schema'
import { and, desc, eq, ilike, isNotNull, max, min, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { measureDbQuery } from '~/lib/db-monitoring'

export function lookup(text: string): Promise<AdminMatch[]> {
  const id = z.uuid().safeParse(text).data
  const pattern = `%${text.replaceAll(/[\\%_]/g, '\\$&')}%`
  return measureDbQuery('admin_lookup', 'select', async () => {
    const matches: AdminMatch[] = []
    const authors = await db.select({ id: users.id, title: users.name }).from(users).where(id ? eq(users.id, id) : ilike(users.name, pattern)).orderBy(users.name, users.id).limit(5)
    for (const author of authors)
      matches.push({ kind: 'user', userId: author.id, ...author })

    if (id) {
      // A shared browser session can contain several distinct identities.
      const rows = await db.select({
        userId: events.userId,
        guestId: events.guestId,
        first: min(events.occurredAt),
        last: max(events.occurredAt),
      }).from(events).where(and(eq(events.sessionId, id), or(isNotNull(events.userId), isNotNull(events.guestId)))).groupBy(events.userId, events.guestId).orderBy(desc(max(events.occurredAt))).limit(8)
      for (const row of rows) {
        const to = row.last!
        const from = new Date(Math.max(row.first!.getTime(), to.getTime() - 89 * 86400000))
        const actor = row.userId ? { kind: 'user' as const, id: row.userId } : { kind: 'guest' as const, id: row.guestId! }
        matches.push({ kind: 'session', actor, id, from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) })
      }
    }

    // Only public titles are searchable. Exact private IDs retain the same redaction as the author report.
    for (const kind of ['trip', 'post'] as const) {
      const table = kind === 'trip' ? trips : posts
      const visible = kind === 'trip' ? eq(trips.visibility, 'public') : eq(posts.status, 'completed')
      const items = await db.select({
        id: table.id,
        userId: table.userId,
        title: sql<string | null>`case when ${visible} then ${table.title} end`,
      }).from(table).where(id ? eq(table.id, id) : and(visible, ilike(table.title, pattern))).orderBy(desc(table.createdAt), table.id).limit(4)
      for (const item of items) {
        if (item.userId)
          matches.push({ ...item, userId: item.userId, kind })
      }
    }
    return matches
  })
}
