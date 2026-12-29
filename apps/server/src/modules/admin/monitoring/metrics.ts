import type { db } from 'db'
import type { monitoringIncidents } from 'db/monitoring'
import type { RuntimeSampler } from './runtime'
import { alertWindowMinutes } from '@injurka/trip-contract/admin'
import { monitoringSamples as samples } from 'db/monitoring'
import { telemetryEvents as events, llmModels, llmTokenUsage as usage, users } from 'db/schema'
import { and, desc, eq, gt, gte, lt, ne, sql, sum } from 'drizzle-orm'

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
type RuntimeMetrics = Awaited<ReturnType<RuntimeSampler['read']>>['metrics']
type ActiveFailure = Pick<typeof monitoringIncidents.$inferSelect, 'detail' | 'threshold'> | undefined

async function readDatabase(tx: Transaction, sampledAt: Date) {
  const midnight = new Date(sampledAt)
  midnight.setUTCHours(0, 0, 0, 0)
  const [connections] = await tx.select({
    connections: sql`count(*)`.mapWith(Number),
    activeConnections: sql`count(*) filter (where state = 'active')`.mapWith(Number),
    maxConnections: sql`current_setting('max_connections')`.mapWith(Number),
    databaseBytes: sql`pg_database_size(current_database())`.mapWith(Number),
  }).from(sql`pg_stat_activity`).where(sql`backend_type = 'client backend'`)
  const [storage] = await tx.select({
    storageBytes: sql`coalesce(sum(${users.currentStorageBytes}), 0)`.mapWith(Number),
  }).from(users)
  const [ai] = await tx.select({
    dailyUsd: sql`coalesce(sum(
      ${usage.inputTokens} * ${llmModels.costPerMillionInputTokens}::numeric
      + ${usage.outputTokens} * ${llmModels.costPerMillionOutputTokens}::numeric
    ), 0) / 1000000`.mapWith(Number),
  }).from(usage).innerJoin(llmModels, eq(usage.model, llmModels.id)).where(and(gte(usage.createdAt, midnight), lt(usage.createdAt, sampledAt)))
  return { ...connections, ...storage, ...ai }
}

// A group is new when its signature was absent in the preceding 24 hours.
// Keep following a breach after its first five minutes until the spike subsides.
async function newFailures(tx: Transaction, start: Date, end: Date, current: ActiveFailure) {
  const detail = sql<string>`concat_ws(' · ', ${events.source}, ${events.operation}, ${events.code}, ${events.status})`
  const recent = gte(events.occurredAt, start)
  const visitors = sql`count(distinct ${events.userId}) filter (where ${recent})
    + count(distinct ${events.guestId}) filter (where ${recent})`.mapWith(Number)
  const active = sql`${detail} = ${current?.detail ?? null}`
  const isNew = sql`min(${events.occurredAt}) >= ${start.toISOString()}::timestamptz`
  // Two simultaneous spikes must not swap places and reopen the same incident every minute.
  const ongoing = sql`case when ${active} and ${visitors} >= ${current?.threshold ?? 0} then 1 else 0 end`
  const range = and(
    sql`${events.failed}`,
    // Use the partial failure index, while excluding delayed offline events.
    gte(events.createdAt, new Date(start.getTime() - 86400000)),
    gte(events.occurredAt, new Date(start.getTime() - 86400000)),
    lt(events.occurredAt, end),
  )
  const [failure] = await tx
    .select({ detail, visitors })
    .from(events)
    .where(range)
    .groupBy(events.source, events.operation, events.code, events.status)
    .having(sql`(${isNew} or ${active}) and ${visitors} > 0`)
    .orderBy(desc(ongoing), desc(visitors), detail)
    .limit(1)
  return failure
}

async function readTelemetry(tx: Transaction, end: Date, droppedDelta: number | null, current: ActiveFailure) {
  if (droppedDelta === null) {
    return {
      requests: null,
      rps: null,
      p95Ms: null,
      p99Ms: null,
      errorPercent: null,
      dropped: null,
      newErrorVisitors: null,
      detail: null,
    }
  }

  const seconds = alertWindowMinutes * 60
  const start = new Date(end.getTime() - seconds * 1000)
  const [api] = await tx.select({
    requests: sql`count(*)`.mapWith(Number),
    errorPercent: sql`100.0 * count(*) filter (where ${events.failed}) / nullif(count(*), 0)`.mapWith(Number),
    p95Ms: sql<number | null>`percentile_disc(0.95) within group (order by ${events.durationMs})`,
    p99Ms: sql<number | null>`percentile_disc(0.99) within group (order by ${events.durationMs})`,
  }).from(events).where(and(gte(events.occurredAt, start), lt(events.occurredAt, end), ne(events.source, 'client')))
  const [previous] = await tx.select({ dropped: sum(samples.droppedDelta) }).from(samples).where(and(gt(samples.sampledAt, start), lt(samples.sampledAt, end)))
  const failure = await newFailures(tx, start, end, current)
  return {
    ...api,
    rps: api.requests / seconds,
    dropped: Number(previous.dropped) + droppedDelta,
    newErrorVisitors: failure?.visitors ?? 0,
    detail: failure?.detail ?? null,
  }
}

export async function collectMetrics(tx: Transaction, sampledAt: Date, runtime: RuntimeMetrics, current: ActiveFailure) {
  const database = await readDatabase(tx, sampledAt)
  const { detail, ...telemetry } = await readTelemetry(tx, sampledAt, runtime.droppedDelta, current)
  const tag = process.env.TRIP_SCHEDULER_RELEASE
  const release = tag && /^v?\d+\.\d+\.\d+[\w.+-]{0,60}$/.test(tag) ? tag : null
  const sample: typeof samples.$inferSelect = { sampledAt, release, ...runtime, ...database, ...telemetry }
  return { sample, detail }
}
