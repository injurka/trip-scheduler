import type { AdminAction, InfrastructureReport, ThresholdHistory } from '@injurka/trip-contract/admin'
import type { Transaction } from './metrics'
import { alertMetrics } from '@injurka/trip-contract/admin'
import { adminActionHistory as history, monitoringIncidents as incidents, monitoringSamples as samples } from 'db/monitoring'
import { users } from 'db/schema'
import { and, between, desc, eq, gt, lte, or, sql } from 'drizzle-orm'
import { ruleValue } from './rules'

export async function actionHistory(tx: Transaction, start: Date, end: Date) {
  const rows = await tx.select({
    id: history.id,
    time: history.time,
    admin: sql<string>`coalesce(nullif(${users.name}, ''), 'Администратор · ' || left(${history.adminId}::text, 8))`,
    reason: history.reason,
    change: history.change,
  }).from(history).leftJoin(users, eq(history.adminId, users.id)).where(between(history.time, start, end)).orderBy(desc(history.time), desc(history.id)).limit(201)
  const actions: AdminAction[] = rows.slice(0, 200).map(row => ({ ...row, time: row.time.toISOString() }))
  return { history: actions, moreHistory: rows.length > 200 }
}

export async function chartMarkers(tx: Transaction, start: Date, end: Date) {
  const markers: NonNullable<InfrastructureReport['markers']> = []
  const rows = await tx.select({
    id: incidents.id,
    metric: incidents.metric,
    opened: incidents.openedAt,
    closed: incidents.closedAt,
  }).from(incidents).where(or(between(incidents.openedAt, start, end), between(incidents.closedAt, start, end))).orderBy(desc(incidents.openedAt)).limit(500)
  for (const { id, metric, opened, closed } of rows) {
    if (opened >= start && opened <= end)
      markers.push({ time: opened.toISOString(), metric, label: `Открыт №${id}`, kind: 'opening' })
    if (closed && closed >= start && closed <= end)
      markers.push({ time: closed.toISOString(), metric, label: `Закрыт №${id}`, kind: 'closing' })
  }
  // These are observed version changes on the process that wrote a sample.
  const changes = tx.select({
    time: samples.sampledAt,
    release: samples.release,
    previous: sql<string | null>`lag(${samples.release}) over (order by ${samples.sampledAt})`.as('previous'),
  }).from(samples).where(between(samples.sampledAt, new Date(start.getTime() - 60000), end)).as('changes')
  const versions = await tx.select().from(changes).where(sql`${changes.time} >= ${start.toISOString()}::timestamptz and ${changes.previous} <> ${changes.release}`).orderBy(desc(changes.time)).limit(100)
  for (const row of versions)
    markers.push({ time: row.time.toISOString(), label: `Версия API · ${row.release}`, kind: 'release' })
  return markers.sort((a, b) => a.time.localeCompare(b.time))
}

type Sample = Pick<typeof samples.$inferSelect, 'sampledAt' | 'connections' | 'maxConnections' | 'requests' | 'p95Ms' | 'errorPercent' | 'newErrorVisitors' | 'dropped' | 'dailyUsd'>

// A threshold is crossed exactly when a rise spans it. Send only these transitions,
// not seven days of raw minute samples. Missing readings cannot signal recovery.
export function summarizeWeek(rows: Sample[]) {
  return new Map(alertMetrics.map((metric) => {
    const week: ThresholdHistory = { rises: [], measured: 0, expected: 7 * 1440 }
    let previous = 0
    let day = -1
    let lastMeasuredAt: string | null = null
    for (const row of rows) {
      const value = ruleValue(metric, row)
      if (value === null)
        continue
      const currentDay = Math.floor(row.sampledAt.getTime() / 86400000)
      if (metric === 'dailyUsd' && day !== currentDay)
        previous = 0
      if (value > previous)
        week.rises.push([previous, value])
      previous = value
      day = currentDay
      week.measured++
      lastMeasuredAt = row.sampledAt.toISOString()
    }
    return [metric, { week, lastMeasuredAt }] as const
  }))
}

export async function readWeek(tx: Transaction, now: Date) {
  const start = new Date(now.getTime() - 7 * 86400000)
  const rows = await tx.select({
    sampledAt: samples.sampledAt,
    connections: samples.connections,
    maxConnections: samples.maxConnections,
    requests: samples.requests,
    p95Ms: samples.p95Ms,
    errorPercent: samples.errorPercent,
    newErrorVisitors: samples.newErrorVisitors,
    dropped: samples.dropped,
    dailyUsd: samples.dailyUsd,
  }).from(samples).where(and(gt(samples.sampledAt, start), lte(samples.sampledAt, now))).orderBy(samples.sampledAt)
  return summarizeWeek(rows)
}
