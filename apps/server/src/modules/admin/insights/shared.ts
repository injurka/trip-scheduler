import type { SQL } from 'drizzle-orm'
import { db } from 'db'
import { telemetryEvents as e } from 'db/schema'
import { isNotNull, or, sql } from 'drizzle-orm'
import { measureDbQuery } from '~/lib/db-monitoring'

export type Read = Pick<typeof db, 'select'>

export function readInsights<T>(report: string, query: (tx: Read) => Promise<T>) {
  return measureDbQuery(`admin_${report}`, 'transaction', () =>
    db.transaction(query, { accessMode: 'read only', isolationLevel: 'repeatable read' }))
}

export const dayMs = 86_400_000
export const midnight = (date: Date) => new Date(Math.floor(date.getTime() / dayMs) * dayMs)
export const iso = (value: string | Date) => new Date(value).toISOString()
export const dateKey = (date: Date) => date.toISOString().slice(0, 10)
export const identified = or(isNotNull(e.userId), isNotNull(e.guestId))
export const visitors = sql`count(distinct ${e.userId}) + count(distinct ${e.guestId})`.mapWith(Number)
export const countWhere = (condition: SQL) => sql`count(*) filter (where ${condition})`.mapWith(Number)
