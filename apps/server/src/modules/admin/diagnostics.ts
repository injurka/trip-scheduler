import type { ReleasesReport, SyncReport } from '@injurka/trip-contract/admin'
import type { SQL } from 'drizzle-orm'
import { db } from 'db'
import { telemetryEvents as e } from 'db/schema'
import { and, between, desc, eq, inArray, isNotNull, max, ne, or, sql } from 'drizzle-orm'
import { measureDbQuery } from '~/lib/db-monitoring'

const iso = (value: string | Date) => new Date(value).toISOString()
const hits = (condition: SQL) => sql`count(*) filter (where ${condition})`.mapWith(Number)
const operation = (name: string) => eq(e.operation, name)

export function getSyncReport(start: Date, end: Date): Promise<SyncReport> {
  const range = between(e.occurredAt, start, end)
  const correctionConflict = and(
    eq(e.source, 'trpc'),
    inArray(e.operation, ['tracking.correctActivities', 'tracking.correctActivity']),
    eq(e.status, 409),
  )
  const device = and(eq(e.source, 'client'), isNotNull(e.deviceId))
  return measureDbQuery('admin_sync', 'transaction', () => db.transaction(async (tx) => {
    const [counts] = await tx.select({
      offline: hits(operation('offline.start')),
      online: hits(operation('offline.end')),
      storageErrors: hits(operation('offline.error')),
      networkErrors: hits(operation('network.error')),
      failures: hits(operation('sync.error')),
      retries: hits(operation('sync.retry')),
      conflicts: hits(or(operation('sync.conflict'), correctionConflict)!),
      recovered: hits(operation('sync.recovered')),
      successes: hits(operation('sync.success')),
      lastSyncAt: max(e.lastSyncAt).mapWith(iso),
    }).from(e).where(and(range, or(device, operation('network.error'), correctionConflict)))

    // Collapse snapshots before summing. The order of arrival changes when a device reconnects.
    const partition = sql`partition by ${e.userId}, ${e.guestId}, ${e.deviceId}`
    const recent = sql`${e.occurredAt} desc, ${e.id} desc`
    const latest = tx.selectDistinctOn([e.userId, e.guestId, e.deviceId], {
      userId: e.userId,
      guestId: e.guestId,
      deviceId: sql<string>`${e.deviceId}`.as('device_id'),
      platform: e.platform,
      release: e.release,
      operation: e.operation,
      code: e.code,
      dbVersion: sql<number | null>`first_value(${e.dbVersion}) over (${partition} order by (${e.dbVersion} is null), ${recent})`.as('db_version'),
      queueSize: sql<number | null>`first_value(${e.queueSize}) over (${partition} order by (${e.queueSize} is null), ${recent})`.as('queue_size'),
      queueAt: sql`max(${e.occurredAt}) filter (where ${e.queueSize} is not null) over (${partition})`.mapWith(iso).as('queue_at'),
      previousQueue: sql<number | null>`nth_value(${e.queueSize}, 2) over (${partition} order by (${e.queueSize} is null), ${recent} rows between unbounded preceding and unbounded following)`.as('previous_queue'),
      lastSyncAt: sql`max(${e.lastSyncAt}) over (${partition})`.mapWith(iso).as('last_sync_at'),
      lastSeen: sql`${e.occurredAt}`.mapWith(iso).as('last_seen'),
      failures: sql`count(*) filter (where ${e.failed}) over (${partition})`.mapWith(Number).as('failures'),
      retries: sql`${hits(operation('sync.retry'))} over (${partition})`.mapWith(Number).as('retries'),
      recovered: sql`${hits(operation('sync.recovered'))} over (${partition})`.mapWith(Number).as('recovered'),
    }).from(e).where(and(range, device)).orderBy(e.userId, e.guestId, e.deviceId, desc(e.occurredAt), desc(e.id)).as('latest')

    const rows = await tx.select({
      latest: {
        userId: latest.userId,
        guestId: latest.guestId,
        deviceId: latest.deviceId,
        platform: latest.platform,
        release: latest.release,
        operation: latest.operation,
        code: latest.code,
        dbVersion: latest.dbVersion,
        queueSize: latest.queueSize,
        queueAt: latest.queueAt,
        previousQueue: latest.previousQueue,
        lastSyncAt: latest.lastSyncAt,
        lastSeen: latest.lastSeen,
        failures: latest.failures,
        retries: latest.retries,
        recovered: latest.recovered,
      },
      devices: sql`count(*) over ()`.mapWith(Number),
      queuedDevices: sql`count(*) filter (where ${latest.queueSize} > 0) over ()`.mapWith(Number),
      pending: sql`coalesce(sum(${latest.queueSize}) over (), 0)`.mapWith(Number),
    }).from(latest).orderBy(sql`${latest.queueSize} desc nulls last`, desc(latest.failures), desc(latest.lastSeen), latest.deviceId).limit(100)
    const { devices = 0, queuedDevices = 0, pending = 0 } = rows[0] ?? {}
    return {
      kind: 'sync' as const,
      asOf: end.toISOString(),
      totals: { ...counts, devices, queuedDevices, pending },
      devices: rows.map(row => row.latest),
    }
  }, { accessMode: 'read only', isolationLevel: 'repeatable read' }))
}

export function getReleasesReport(start: Date, end: Date, platform?: string): Promise<ReleasesReport> {
  const api = ne(e.source, 'client')
  const failed = eq(e.failed, true)
  const timed = sql`percentile_disc(0.95) within group (order by ${e.durationMs})`
  const vital = (name: string) => sql<number | null>`percentile_disc(0.75) within group (order by ${e.durationMs}) filter (where ${operation(name)})`
  const sessions = sql`count(distinct (${e.userId}, ${e.guestId}, ${e.sessionId}))`
  return measureDbQuery('admin_releases', 'select', async () => {
    const releases = await db.select({
      release: sql<string>`${e.release}`,
      lastSeen: max(e.occurredAt).mapWith(iso),
      visitors: sql`count(distinct ${e.userId}) + count(distinct ${e.guestId})`.mapWith(Number),
      sessions: sql`${sessions} filter (where ${e.sessionId} is not null)`.mapWith(Number),
      failedSessions: sql`${sessions} filter (where ${e.sessionId} is not null and ${failed})`.mapWith(Number),
      errors: hits(failed),
      networkErrors: hits(operation('network.error')),
      requests: hits(api),
      apiErrors: hits(and(api, failed)!),
      apiP95: sql<number | null>`${timed} filter (where ${api})`,
      readyP95: sql<number | null>`${timed} filter (where ${operation('app.ready')})`,
      readySamples: hits(and(operation('app.ready'), isNotNull(e.durationMs))!),
      apiSamples: hits(and(api, isNotNull(e.durationMs))!),
      fcpSamples: hits(and(operation('page.fcp'), isNotNull(e.durationMs))!),
      lcpSamples: hits(and(operation('page.lcp'), isNotNull(e.durationMs))!),
      inpSamples: hits(and(operation('page.inp'), isNotNull(e.durationMs))!),
      clsSamples: hits(isNotNull(e.cls)),
      fcp: vital('page.fcp'),
      lcp: vital('page.lcp'),
      inp: vital('page.inp'),
      cls: sql<number | null>`percentile_disc(0.75) within group (order by ${e.cls})`,
    }).from(e).where(and(between(e.occurredAt, start, end), isNotNull(e.release), platform ? eq(e.platform, platform) : undefined)).groupBy(e.release).orderBy(desc(max(e.occurredAt)), e.release).limit(50)
    return { kind: 'releases' as const, releases }
  })
}
