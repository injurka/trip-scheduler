import type { SystemReport } from '@injurka/trip-contract/system-report'
import type { SQL } from 'drizzle-orm'
import { db, pool } from 'db'
import {
  activities,
  comments,
  llmModels,
  llmTokenUsage,
  memories,
  plans,
  postMedia,
  posts,
  storageCleanupTasks,
  tripImages,
  trips,
  users,
} from 'db/schema'
import { between, count, countDistinct, desc, eq, gt, gte, sql } from 'drizzle-orm'
import { measureDbQuery } from '~/lib/db-monitoring'

function countWhere(condition: SQL) {
  return sql`count(*) filter (where ${condition})`.mapWith(Number)
}

function mediaTotals(table: typeof tripImages | typeof postMedia, since: Date, until: Date) {
  // Media timestamps use the database's local clock without a time zone.
  const recent = between(
    table.createdAt,
    sql`${since.toISOString()}::timestamptz::timestamp`,
    sql`${until.toISOString()}::timestamptz::timestamp`,
  )
  return {
    files: count(),
    bytes: sql`coalesce(sum(${table.sizeBytes}), 0)`.mapWith(Number),
    newFiles: countWhere(recent),
    newBytes: sql`coalesce(sum(${table.sizeBytes}) filter (where ${recent}), 0)`.mapWith(Number),
  }
}

async function sampleProcess(): Promise<SystemReport['process']> {
  const started = performance.now()
  const previous = process.cpuUsage()
  await Bun.sleep(250)
  const { user, system } = process.cpuUsage(previous)
  const elapsedMs = performance.now() - started
  const { rss, heapUsed } = process.memoryUsage()
  return {
    uptimeSeconds: Math.floor(process.uptime()),
    rssBytes: rss,
    heapUsedBytes: heapUsed,
    cpuPercent: (user + system) / 1000 / elapsedMs * 100,
  }
}

async function readDatabase(since: Date, until: Date) {
  const started = performance.now()
  await measureDbQuery('admin_ping', 'select', () => db.execute(sql`select 1`))
  const pingMs = performance.now() - started

  // Keep the dashboard on one connection and one snapshot while it reads multiple totals.
  return measureDbQuery('admin_system', 'transaction', () => db.transaction(async (tx) => {
    const [accounts] = await tx.select({
      users: count(),
      newUsers: countWhere(between(users.createdAt, since, until)),
      usedBytes: sql`coalesce(sum(${users.currentStorageBytes}), 0)`.mapWith(Number),
      quotaBytes: sql`coalesce(sum(${plans.maxStorageBytes}), 0)`.mapWith(Number),
      usersAtLimit: countWhere(gte(users.currentStorageBytes, plans.maxStorageBytes)),
    }).from(users).innerJoin(plans, eq(users.planId, plans.id))

    const [travel] = await tx.select({
      trips: count(),
      newTrips: countWhere(between(trips.createdAt, since, until)),
      publicTrips: countWhere(eq(trips.visibility, 'public')),
      completedTrips: countWhere(eq(trips.status, 'completed')),
      plannedTrips: countWhere(eq(trips.status, 'planned')),
      draftTrips: countWhere(eq(trips.status, 'draft')),
      activities: tx.$count(activities),
      posts: tx.$count(posts),
      comments: tx.$count(comments),
      memories: tx.$count(memories),
    }).from(trips)

    const [cleanup] = await tx.select({
      sizeBytes: sql`pg_database_size(current_database())`.mapWith(Number),
      cleanupPending: count(),
      cleanupRetries: countWhere(gt(storageCleanupTasks.attempts, 0)),
    }).from(storageCleanupTasks)

    const media = await tx.select({
      placement: tripImages.placement,
      ...mediaTotals(tripImages, since, until),
    }).from(tripImages).groupBy(tripImages.placement).orderBy(tripImages.placement)
    const [postFiles] = await tx.select(mediaTotals(postMedia, since, until)).from(postMedia)

    const estimatedUsd = sql`(
      sum(${llmTokenUsage.inputTokens}) * ${llmModels.costPerMillionInputTokens}::numeric
      + sum(${llmTokenUsage.outputTokens}) * ${llmModels.costPerMillionOutputTokens}::numeric
    ) / 1000000`.mapWith(Number)
    const ai = await tx.select({
      model: llmModels.id,
      requests: count(),
      users: countDistinct(llmTokenUsage.userId),
      inputTokens: sql`sum(${llmTokenUsage.inputTokens})`.mapWith(Number),
      outputTokens: sql`sum(${llmTokenUsage.outputTokens})`.mapWith(Number),
      estimatedUsd,
    })
      .from(llmTokenUsage)
      .innerJoin(llmModels, eq(llmTokenUsage.model, llmModels.id))
      .where(between(llmTokenUsage.createdAt, since, until))
      .groupBy(llmModels.id)
      .orderBy(desc(estimatedUsd), llmModels.id)

    const { users: totalUsers, newUsers, ...storage } = accounts
    const { sizeBytes, ...queue } = cleanup
    return {
      sizeBytes,
      pingMs,
      product: { users: totalUsers, newUsers, ...travel },
      storage: {
        ...storage,
        ...queue,
        media: postFiles.files ? [...media, { placement: 'post' as const, ...postFiles }] : media,
      },
      ai,
    }
  }, { accessMode: 'read only', isolationLevel: 'repeatable read' }))
}

export async function getSystemReport(days: number): Promise<SystemReport> {
  const now = new Date()
  const since = new Date(now)
  since.setUTCHours(0, 0, 0, 0)
  since.setUTCDate(since.getUTCDate() - days + 1)

  const [runtime, { sizeBytes, pingMs, product, storage, ai }] = await Promise.all([
    sampleProcess(),
    readDatabase(since, now),
  ])

  return {
    capturedAt: now.toISOString(),
    since: since.toISOString(),
    process: runtime,
    database: {
      sizeBytes,
      pingMs,
      poolTotal: pool.totalCount,
      poolIdle: pool.idleCount,
      poolWaiting: pool.waitingCount,
      poolMax: pool.options.max,
    },
    product,
    storage,
    ai,
  }
}
