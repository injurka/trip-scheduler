import type { IssueCommand } from './admin-investigation'
import { z } from 'zod'

export const alertMetrics = ['errorPercent', 'p95Ms', 'dropped', 'connectionPercent', 'newErrorVisitors', 'dailyUsd'] as const
export type AlertMetric = typeof alertMetrics[number]
export const alertWindowMinutes = 5
export const alertMinRequests = 20
export const alertCooldownMinutes = 30
export const slowDbMs = 250
export const adminReason = z.string().trim().min(1).max(300)

export const alertLimits = {
  errorPercent: { max: 100, integer: false },
  p95Ms: { max: 3600000, integer: true },
  dropped: { max: 1000000000, integer: true },
  connectionPercent: { max: 100, integer: false },
  newErrorVisitors: { max: 1000000000, integer: true },
  dailyUsd: { max: 1000000, integer: false },
}

export function validAlertThreshold(metric: AlertMetric, value: number) {
  const { max, integer } = alertLimits[metric]
  return Number.isFinite(value) && value >= 0.000001 && value <= max && Number(value.toFixed(6)) === value && (!integer || Number.isInteger(value))
}

export const monitoringCommandSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('saveRule'),
    metric: z.enum(alertMetrics),
    enabled: z.boolean(),
    telegram: z.boolean(),
    threshold: z.number().positive(),
    revision: z.int().min(0).max(2147483646),
    reason: adminReason.optional(),
  }).refine(rule => validAlertThreshold(rule.metric, rule.threshold)),
  z.strictObject({
    kind: z.literal('closeIncident'),
    id: z.int().positive(),
    reason: adminReason.optional(),
  }),
  z.strictObject({
    kind: z.literal('takeIncident'),
    id: z.int().positive(),
  }),
  z.strictObject({
    kind: z.literal('commentIncident'),
    id: z.int().positive(),
    reason: adminReason,
  }),
])
export type MonitoringCommand = z.infer<typeof monitoringCommandSchema>
export type AlertRule = Omit<Extract<MonitoringCommand, { kind: 'saveRule' }>, 'kind' | 'reason'>

export interface ThresholdHistory {
  /** Changes from a lower value to a higher one, skipping unavailable samples. */
  rises: [number, number][]
  measured: number
  expected: number
}

export interface AlertsReport {
  kind: 'alerts'
  sampledAt: string | null
  /** Omitted when the current snapshot belongs to the selected period. Null means no sample in the period. */
  historicalAt?: string | null
  telegramReady: boolean
  rules: (AlertRule & {
    value: number | null
    historicalValue?: number | null
    incidents: number
    active: number
    muted?: boolean
    lastMeasuredAt?: string | null
    week?: ThresholdHistory
    updatedAt: string | null
  })[]
}

export type IncidentDelivery = 'off' | 'suppressed' | 'pending' | 'sent' | 'failed'
export interface Incident {
  id: number
  metric: AlertMetric
  detail: string | null
  threshold: number
  peak: number
  value: number
  openedAt: string
  lastSeen: string
  closedAt: string | null
  closedBy: 'admin' | 'recovery' | 'disabled' | null
  delivery: IncidentDelivery
  recoveredAt?: string | null
  endedBy?: 'recovery' | 'disabled' | null
  assignedTo?: string | null
  insufficient?: boolean
}

type RuleSettings = Pick<AlertRule, 'enabled' | 'telegram' | 'threshold'>
export type AdminChange
  = | { kind: 'rule', metric: AlertMetric, before: RuleSettings, after: RuleSettings }
    | { kind: 'issue', operation: string, eventId: number, before: IssueCommand['state'], after: IssueCommand['state'] }
    | { kind: 'closeIncident' | 'takeIncident' | 'commentIncident', metric: AlertMetric, id: number }

export interface AdminAction {
  id: number
  time: string
  admin: string
  change: AdminChange
  reason: string | null
}

export interface IncidentsReport {
  kind: 'incidents'
  items: Incident[]
  active: number
  closed: number
  failed: number
  more: boolean
  history?: AdminAction[]
  moreHistory?: boolean
}

export interface InfrastructureMetrics {
  cpuPercent: number | null
  rssBytes: number
  lagMs: number | null
  connections: number
  databaseBytes: number
  storageBytes: number
  freeBytes: number | null
  receivedBps: number | null
  sentBps: number | null
  rps: number | null
  p95Ms: number | null
  p99Ms: number | null
}

export interface InfrastructureSample extends InfrastructureMetrics {
  sampledAt: string
  uptimeSeconds: number
  heapBytes: number
  totalBytes: number | null
  activeConnections: number
  maxConnections: number
  poolTotal: number
  poolWaiting: number
  poolMax: number
  requests: number | null
  errorPercent: number | null
  dropped: number | null
}

export interface InfrastructureReport {
  kind: 'infrastructure'
  latest: InfrastructureSample | null
  intervalMinutes: number
  trend: ({ time: string } & Record<keyof InfrastructureMetrics, number | null> & Partial<Record<AlertMetric, number | null>>)[]
  thresholds?: Partial<Record<AlertMetric, number>>
  markers?: { time: string, label: string, metric?: AlertMetric, kind: 'opening' | 'closing' | 'release' }[]
  tables: { name: string, bytes: number }[]
  slow: { table: string, operation: string, calls: number, maxMs: number }[]
}
