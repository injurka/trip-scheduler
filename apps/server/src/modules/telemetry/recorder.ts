import { inArray, lt } from 'drizzle-orm'
import { db } from '~/../db'
import { telemetryEvents, users } from '~/../db/schema'
import { measureDbQuery } from '~/lib/db-monitoring'

export type TelemetryEvent = typeof telemetryEvents.$inferInsert
const retentionDays = 90

function insertBatch(rows: TelemetryEvent[]) {
  return measureDbQuery('telemetry_events', 'insert', () => db.insert(telemetryEvents).values(rows))
}

async function writeBatch(rows: TelemetryEvent[]) {
  try {
    await insertBatch(rows)
    return rows.length
  }
  catch (error) {
    // Deleting an account can race the queue. Don't lose unrelated visitors' events.
    const cause = error instanceof Error ? error.cause : null
    if (!cause || typeof cause !== 'object' || !('code' in cause) || cause.code !== '23503')
      throw error
    const ids = rows.flatMap(row => row.userId ? [row.userId] : [])
    const active = await measureDbQuery('users', 'select', () => db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, ids)))
    const existing = new Set(active.map(user => user.id))
    const valid = rows.filter(row => !row.userId || existing.has(row.userId))
    if (valid.length)
      await insertBatch(valid)
    return valid.length
  }
}

// One writer per process. A stalled database can fill the queue but never blocks an API call.
export class TelemetryRecorder {
  private queue: TelemetryEvent[] = []
  private writing = 0
  private stored = 0
  private dropped = 0
  private timer?: ReturnType<typeof setTimeout>

  constructor(
    private readonly write: (rows: TelemetryEvent[]) => Promise<number>,
    readonly enabled: boolean,
    private readonly capacity = 2048,
  ) {}

  stats() {
    return {
      enabled: this.enabled,
      pending: this.queue.length + this.writing,
      dropped: this.dropped,
      stored: this.stored,
      retentionDays,
    }
  }

  enqueue(rows: TelemetryEvent[]) {
    if (!this.enabled)
      return false
    if (this.queue.length + this.writing + rows.length > this.capacity) {
      this.dropped += rows.length
      return false
    }

    const createdAt = new Date()
    for (const row of rows)
      this.queue.push({ ...row, createdAt })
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
        this.stored += saved
        this.dropped += rows.length - saved
      }
      catch {
        // Drizzle exceptions contain the query parameters. Expose a count, never the payload.
        this.dropped += rows.length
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
  const expired = db.select({ id: telemetryEvents.id }).from(telemetryEvents).where(lt(telemetryEvents.createdAt, cutoff)).orderBy(telemetryEvents.createdAt, telemetryEvents.id).limit(limit)
  while (true) {
    const deleted = await measureDbQuery('telemetry_events', 'delete', () => db
      .delete(telemetryEvents)
      .where(inArray(telemetryEvents.id, expired)))
    if (deleted.rowCount !== limit)
      break
  }
}
