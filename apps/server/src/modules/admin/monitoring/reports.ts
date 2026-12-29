import type { AlertsReport, IncidentsReport, InfrastructureMetrics, InfrastructureReport } from '@injurka/trip-contract/admin'
import type { SQL } from 'drizzle-orm'
import type { Transaction } from './metrics'
import { db } from 'db'
import { monitoringIncidents as incidents, monitoringRules as rules, monitoringSamples as samples, monitoringSlowOperations as slow } from 'db/monitoring'
import { and, between, count, desc, gte, isNull, lte, max, min, or, sql, sum } from 'drizzle-orm'
import { measureDbQuery } from '~/lib/db-monitoring'
import { configuredRules, ruleValue } from './rules'
import { telegramConfig } from './telegram'

function readMonitoring<T>(query: (tx: Transaction) => Promise<T>) {
  return measureDbQuery('monitoring', 'transaction', () => db.transaction(query, {
    accessMode: 'read only',
    isolationLevel: 'repeatable read',
  }))
}

function average(column: typeof samples[keyof InfrastructureMetrics]) {
  return sql`avg(${column})`.mapWith(Number)
}

async function trendData(tx: Transaction, start: Date, end: Date, range: SQL) {
  const days = (end.getTime() - start.getTime()) / 86400000
  const intervalMinutes = days <= 1 ? 10 : days <= 7 ? 60 : days <= 30 ? 360 : 1440
  const step = intervalMinutes * 60000
  const rows = await tx.select({
    bucket: sql`floor(extract(epoch from ${samples.sampledAt}) / ${step / 1000})`.mapWith(Number),
    cpuPercent: average(samples.cpuPercent),
    rssBytes: max(samples.rssBytes),
    lagMs: max(samples.lagMs),
    connections: max(samples.connections),
    databaseBytes: max(samples.databaseBytes),
    storageBytes: max(samples.storageBytes),
    freeBytes: min(samples.freeBytes),
    receivedBps: average(samples.receivedBps),
    sentBps: average(samples.sentBps),
    rps: average(samples.rps),
    p95Ms: max(samples.p95Ms),
    p99Ms: max(samples.p99Ms),
  }).from(samples).where(range).groupBy(sql`1`)
  const points = new Map(rows.map(({ bucket, ...values }) => [bucket, values]))
  const trend: InfrastructureReport['trend'] = []
  for (let bucket = Math.floor(start.getTime() / step); bucket * step <= end.getTime(); bucket++) {
    const values = points.get(bucket) ?? {
      cpuPercent: null,
      rssBytes: null,
      lagMs: null,
      connections: null,
      databaseBytes: null,
      storageBytes: null,
      freeBytes: null,
      receivedBps: null,
      sentBps: null,
      rps: null,
      p95Ms: null,
      p99Ms: null,
    }
    trend.push({ time: new Date(bucket * step).toISOString(), ...values })
  }
  return { intervalMinutes, trend }
}

export function getInfrastructureReport(start: Date, end: Date): Promise<InfrastructureReport> {
  return readMonitoring<InfrastructureReport>(async (tx) => {
    const range = between(samples.sampledAt, start, end)
    const [sample] = await tx.select().from(samples).where(range).orderBy(desc(samples.sampledAt)).limit(1)
    const tables = await tx.select({
      name: sql<string>`relname`,
      bytes: sql`pg_total_relation_size(relid)`.mapWith(Number),
    }).from(sql`pg_stat_user_tables`).where(sql`schemaname = current_schema()`).orderBy(sql`2 desc, 1`).limit(20)
    const operations = await tx.select({
      table: slow.table,
      operation: slow.operation,
      calls: sum(slow.calls).mapWith(Number),
      maxMs: max(slow.maxMs).mapWith(Number),
    }).from(slow).where(between(slow.sampledAt, start, end)).groupBy(slow.table, slow.operation).orderBy(desc(max(slow.maxMs)), slow.table, slow.operation).limit(20)
    const { droppedDelta, newErrorVisitors, dailyUsd, ...metrics } = sample ?? {}
    return {
      kind: 'infrastructure',
      latest: sample ? { ...metrics, sampledAt: sample.sampledAt.toISOString() } : null,
      ...await trendData(tx, start, end, range),
      tables,
      slow: operations,
    }
  })
}

export function getAlertsReport(start: Date, end: Date): Promise<AlertsReport> {
  return readMonitoring<AlertsReport>(async (tx) => {
    // Rules are live even when the operator inspects an earlier reporting window.
    const [latest] = await tx.select().from(samples).orderBy(desc(samples.sampledAt)).limit(1)
    const outside = latest && (latest.sampledAt > end || latest.sampledAt < start)
    const [historical] = outside && latest.sampledAt > end
      ? await tx.select().from(samples).where(between(samples.sampledAt, start, end)).orderBy(desc(samples.sampledAt)).limit(1)
      : []
    const configured = configuredRules(await tx.select().from(rules))
    const opened = between(incidents.openedAt, start, end)
    const active = isNull(incidents.closedAt)
    const counts = await tx.select({
      metric: incidents.metric,
      opened: sql`count(*) filter (where ${opened})`.mapWith(Number),
      active: sql`count(*) filter (where ${active})`.mapWith(Number),
    }).from(incidents).where(or(opened, active)).groupBy(incidents.metric)
    return {
      kind: 'alerts',
      sampledAt: latest?.sampledAt.toISOString() ?? null,
      historicalAt: outside ? historical?.sampledAt.toISOString() ?? null : undefined,
      telegramReady: Boolean(telegramConfig()),
      rules: configured.map(({ metric, threshold, enabled, telegram, revision, updatedAt }) => {
        const totals = counts.find(row => row.metric === metric)
        return {
          metric,
          threshold,
          enabled,
          telegram,
          revision,
          value: latest ? ruleValue(metric, latest) : null,
          historicalValue: historical ? ruleValue(metric, historical) : undefined,
          incidents: totals?.opened ?? 0,
          active: totals?.active ?? 0,
          updatedAt: updatedAt?.toISOString() ?? null,
        }
      }),
    }
  })
}

export function getIncidentsReport(start: Date, end: Date): Promise<IncidentsReport> {
  return readMonitoring<IncidentsReport>(async (tx) => {
    const range = and(lte(incidents.openedAt, end), or(isNull(incidents.closedAt), gte(incidents.closedAt, start)))
    const [totals] = await tx.select({
      total: count(),
      closed: count(incidents.closedAt),
      failed: sql`count(*) filter (where ${incidents.delivery} = 'failed')`.mapWith(Number),
    }).from(incidents).where(range)
    const items = await tx.select().from(incidents).where(range).orderBy(desc(isNull(incidents.closedAt)), desc(incidents.openedAt), desc(incidents.id)).limit(200)
    return {
      kind: 'incidents',
      active: totals.total - totals.closed,
      closed: totals.closed,
      failed: totals.failed,
      more: items.length < totals.total,
      items: items.map(({ closedById, recoveredAt, openedAt, closedAt, lastSeen, ...event }) => ({
        ...event,
        openedAt: openedAt.toISOString(),
        closedAt: closedAt?.toISOString() ?? null,
        lastSeen: lastSeen.toISOString(),
      })),
    }
  })
}
