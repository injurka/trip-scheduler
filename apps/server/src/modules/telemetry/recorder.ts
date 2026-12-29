import { inArray, lt } from 'drizzle-orm'
import { db } from '~/../db'
import { aiAttempts, generationRuns, telemetryEvents, users } from '~/../db/schema'
import { measureDbQuery } from '~/lib/db-monitoring'

export type TelemetryEvent = typeof telemetryEvents.$inferInsert
const retentionDays = 90

async function insertBatch(rows: TelemetryEvent[]) {
  const result = await measureDbQuery('telemetry_events', 'insert', () => db.insert(telemetryEvents).values(rows).onConflictDoNothing())
  const stored = result.rowCount ?? 0
  return { stored, duplicates: rows.length - stored }
}

async function writeBatch(rows: TelemetryEvent[]) {
  try {
    return await insertBatch(rows)
  }
  catch (error) {
    // Deleting an account can race the queue. Don't lose unrelated visitors' events.
    const cause = error instanceof Error ? error.cause : null
    if (!cause || typeof cause !== 'object' || !('code' in cause) || cause.code !== '23503')
      throw error
    const ids = rows.flatMap(row => [row.userId, row.linkedUserId].filter((id): id is string => !!id))
    const active = await measureDbQuery('users', 'select', () => db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, ids)))
    const existing = new Set(active.map(user => user.id))
    const valid = rows.filter(row => !row.userId || existing.has(row.userId))
      .map(row => row.linkedUserId && !existing.has(row.linkedUserId) ? { ...row, linkedUserId: null } : row)
    // Account cleanup is intentional, not failed persistence or a replay.
    return valid.length ? insertBatch(valid) : { stored: 0, duplicates: 0 }
  }
}

// One writer per process. A stalled database can fill the queue but never blocks an API call.
export class TelemetryRecorder {
  private queue: TelemetryEvent[] = []
  private writing = 0
  private stored = 0
  private duplicates = 0
  private overflow = 0
  private writeFailures = 0
  private timer?: ReturnType<typeof setTimeout>

  constructor(
    private readonly write: (rows: TelemetryEvent[]) => Promise<number | { stored: number, duplicates: number }>,
    readonly enabled: boolean,
    private readonly capacity = 2048,
  ) {}

  stats() {
    return {
      enabled: this.enabled,
      pending: this.queue.length + this.writing,
      dropped: this.overflow + this.writeFailures,
      duplicates: this.duplicates,
      overflow: this.overflow,
      writeFailures: this.writeFailures,
      stored: this.stored,
      retentionDays,
    }
  }

  enqueue(rows: TelemetryEvent[]) {
    if (!this.enabled)
      return false
    if (this.queue.length + this.writing + rows.length > this.capacity) {
      this.overflow += rows.length
      return false
    }

    const createdAt = new Date()
    for (const row of rows)
      this.queue.push({ ...row, createdAt, occurredAt: row.occurredAt ?? createdAt })
    if (!this.writing && !this.timer)
      this.timer = setTimeout(() => void this.flush(), 500).unref()
    return true
  }

  async flush() {
    if (this.writing)
      return
    clearTimeout(this.timer)
    this.timer = undefined
    while (this.queue.length) {
      const rows = this.queue.splice(0, 100)
      this.writing = rows.length
      try {
        const saved = await this.write(rows)
        this.stored += typeof saved === 'number' ? saved : saved.stored
        this.duplicates += typeof saved === 'number' ? rows.length - saved : saved.duplicates
      }
      catch {
        // Drizzle exceptions contain the query parameters. Expose a count, never the payload.
        this.writeFailures += rows.length
      }
      finally {
        this.writing = 0
      }
    }
  }
}

export const recorder = new TelemetryRecorder(writeBatch, process.env.TELEMETRY_ENABLED !== 'false')

export function telemetryStats() {
  return recorder.stats()
}

export async function pruneTelemetry() {
  const cutoff = new Date(Date.now() - retentionDays * 86400000)
  const limit = 5000
  // Bound transaction size when catching up after downtime.
  for (const [name, table] of [['telemetry_events', telemetryEvents], ['ai_attempts', aiAttempts], ['admin_generation_runs', generationRuns]] as const) {
    const expired = db.select({ id: table.id }).from(table).where(lt(table.createdAt, cutoff)).orderBy(table.createdAt, table.id).limit(limit)
    while (true) {
      const deleted = await measureDbQuery(name, 'delete', () => db
        .delete(table)
        .where(inArray(table.id, expired)))
      if (deleted.rowCount !== limit)
        break
    }
  }
}
