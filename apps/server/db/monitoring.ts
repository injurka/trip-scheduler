import type { AdminChange, AlertMetric, Incident, IncidentDelivery } from '@injurka/trip-contract/admin'
import { sql } from 'drizzle-orm'
import { bigint, bigserial, boolean, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

// A single sample per UTC minute across all API replicas.
export const monitoringSamples = pgTable('monitoring_samples', {
  sampledAt: timestamp('sampled_at', { withTimezone: true }).primaryKey(),
  release: text('release'),
  uptimeSeconds: integer('uptime_seconds').notNull(),
  cpuPercent: doublePrecision('cpu_percent'),
  rssBytes: bigint('rss_bytes', { mode: 'number' }).notNull(),
  heapBytes: bigint('heap_bytes', { mode: 'number' }).notNull(),
  lagMs: doublePrecision('lag_ms'),
  freeBytes: bigint('free_bytes', { mode: 'number' }),
  totalBytes: bigint('total_bytes', { mode: 'number' }),
  receivedBps: doublePrecision('received_bps'),
  sentBps: doublePrecision('sent_bps'),
  connections: integer('connections').notNull(),
  activeConnections: integer('active_connections').notNull(),
  maxConnections: integer('max_connections').notNull(),
  poolTotal: integer('pool_total').notNull(),
  poolWaiting: integer('pool_waiting').notNull(),
  poolMax: integer('pool_max').notNull(),
  databaseBytes: bigint('database_bytes', { mode: 'number' }).notNull(),
  storageBytes: bigint('storage_bytes', { mode: 'number' }).notNull(),
  requests: integer('requests'),
  rps: doublePrecision('rps'),
  p95Ms: integer('p95_ms'),
  p99Ms: integer('p99_ms'),
  errorPercent: doublePrecision('error_percent'),
  droppedDelta: integer('dropped_delta'),
  dropped: bigint('dropped', { mode: 'number' }),
  newErrorVisitors: integer('new_error_visitors'),
  dailyUsd: doublePrecision('daily_usd').notNull(),
})

export const monitoringSlowOperations = pgTable('monitoring_slow_operations', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  sampledAt: timestamp('sampled_at', { withTimezone: true }).notNull().references(() => monitoringSamples.sampledAt, { onDelete: 'cascade' }),
  table: text('table_name').notNull(),
  operation: text('operation').notNull(),
  calls: integer('calls').notNull(),
  maxMs: doublePrecision('max_ms').notNull(),
}, t => [index('monitoring_slow_time_idx').on(t.sampledAt)])

export const monitoringRules = pgTable('monitoring_rules', {
  metric: text('metric').$type<AlertMetric>().primaryKey(),
  enabled: boolean('enabled').notNull(),
  threshold: doublePrecision('threshold').notNull(),
  telegram: boolean('telegram').notNull(),
  revision: integer('revision').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by').notNull(),
  lastAttempt: timestamp('last_attempt', { withTimezone: true }),
})

export const monitoringIncidents = pgTable('monitoring_incidents', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  metric: text('metric').$type<AlertMetric>().notNull(),
  detail: text('detail'),
  threshold: doublePrecision('threshold').notNull(),
  value: doublePrecision('value').notNull(),
  peak: doublePrecision('peak').notNull(),
  openedAt: timestamp('opened_at', { withTimezone: true }).notNull(),
  lastSeen: timestamp('last_seen', { withTimezone: true }).notNull(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  closedBy: text('closed_by').$type<Incident['closedBy']>(),
  closedById: uuid('closed_by_id'),
  assignedToId: uuid('assigned_to_id'),
  endedBy: text('ended_by', { enum: ['recovery', 'disabled'] }),
  // A manual close mutes the same breach until it ends.
  recoveredAt: timestamp('recovered_at', { withTimezone: true }),
  delivery: text('delivery').$type<IncidentDelivery>().notNull(),
}, t => [
  uniqueIndex('monitoring_current_idx').on(t.metric).where(sql`${t.recoveredAt} is null`),
  index('monitoring_opened_idx').on(t.openedAt),
  index('monitoring_closed_idx').on(t.closedAt),
])

// Keep the action independent of user and event cleanup. Resolve names when reading.
export const adminActionHistory = pgTable('admin_action_history', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  time: timestamp('time', { withTimezone: true }).notNull().defaultNow(),
  adminId: uuid('admin_id').notNull(),
  change: jsonb('change').$type<AdminChange>().notNull(),
  reason: text('reason'),
}, t => [index('admin_action_history_time_idx').on(t.time)])
