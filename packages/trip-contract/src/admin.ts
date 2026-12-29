import type { ReleasesReport, SyncReport } from './admin-diagnostics'
import type { AiReport, FunnelsReport, OverviewInsights, RetentionReport, TripsReport } from './admin-insights'
import type { IssuesReport, SessionsReport } from './admin-investigation'
import type { AlertsReport, IncidentsReport, InfrastructureReport } from './admin-monitoring'
import type { SystemReport } from './system-report'
import { z } from 'zod'
import { contentQuerySchema } from './admin-content'
import { dateWindowSchema, issueStates } from './admin-investigation'

export * from './admin-content'
export * from './admin-diagnostics'
export * from './admin-insights'
export * from './admin-investigation'
export * from './admin-monitoring'

export const periods = [1, 7, 30, 90] as const
const days = z.literal(periods)
const source = z.enum(['client', 'http', 'trpc'])
const actor = z.strictObject({ kind: z.enum(['user', 'guest']), id: z.uuid() })
export const pageSize = 25
const period = { days, range: dateWindowSchema.optional() }
const page = z.int().min(1).max(100_000)
export const lookupSchema = z.strictObject({ text: z.string().trim().min(2).max(80) })
export type AdminMatch
  = | { kind: 'session', id: string, actor: Actor, from: string, to: string }
    | { kind: 'user' | 'trip' | 'post', id: string, userId: string, title: string | null }

export const adminPlatforms = ['web', 'mobile-web', 'tauri', 'android', 'ios', 'pwa'] as const
const platform = z.enum(adminPlatforms).optional()
const eventWindow = z.strictObject({ from: z.iso.datetime(), to: z.iso.datetime() })
  .refine(({ from, to }) => Date.parse(from) <= Date.parse(to))
const release = z.string().min(1).max(80)
const simple = <K extends string>(kind: K) => z.strictObject({ kind: z.literal(kind), ...period })
export const reportQuerySchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('overview'), ...period, compare: dateWindowSchema.optional() }),
  simple('adoption'),
  simple('performance'),
  simple('system'),
  simple('sync'),
  z.strictObject({ kind: z.literal('releases'), ...period, platform }),
  simple('infrastructure'),
  simple('incidents'),
  simple('alerts'),
  simple('retention'),
  simple('funnels'),
  simple('trips'),
  simple('ai'),
  simple('settings'),
  z.strictObject({ kind: z.literal('issues'), ...period, page, sort: z.enum(['hits', 'visitors']).optional(), state: z.enum([...issueStates, 'regressed']).optional(), search: z.string().max(80).optional() }),
  z.strictObject({
    kind: z.literal('sessions'),
    ...period,
    content: contentQuerySchema.optional(),
    page,
    actor: actor.optional(),
    sessionId: z.uuid().optional(),
    errors: z.boolean().optional(),
    source: source.optional(),
    focus: z.int().positive().optional(),
    after: z.int().positive().optional(),
  }),
  z.strictObject({
    kind: z.literal('visitors'),
    ...period,
    activeOnly: z.boolean().optional(),
    audience: z.enum(['all', 'user', 'guest']),
    search: z.string().trim().max(80),
    page,
    sort: z.enum(['recent', 'views', 'errors', 'sessions']),
  }),
  z.strictObject({
    kind: z.literal('events'),
    ...period,
    source: source.optional(),
    errors: z.boolean(),
    operation: z.string().min(1).max(140).optional(),
    screen: z.string().max(50).optional(),
    actor: actor.optional(),
    sessionId: z.uuid().optional(),
    before: z.int().positive().optional(),
    release: release.optional(),
    platform,
    window: eventWindow.optional(),
    frame: z.string().max(100).nullable().optional(),
    code: z.string().max(100).nullable().optional(),
    status: z.int().min(100).max(599).nullable().optional(),
  }),
]).refine(q => q.kind !== 'sessions' || (
  (!q.focus || (q.sessionId && !q.after)) && (!q.sessionId || q.actor) && (!q.after || q.sessionId)
  && (!q.content || (q.actor?.kind === 'user' && !q.sessionId && !q.source && !q.errors && q.page === 1))
))
export type ReportQuery = z.infer<typeof reportQuerySchema>
export type Period = z.infer<typeof days>

// The API and the dashboard use the same boundaries for inclusion and retention checks.
export function activeSince(end: Date) {
  return new Date(end.getTime() - 5 * 60_000)
}

export function calendarStart(end: Date, days: Period) {
  const day = 86_400_000
  const midnight = Math.floor(end.getTime() / day) * day
  return new Date(midnight - (days - 1) * day)
}

export type Actor = z.infer<typeof actor>
export type Source = z.infer<typeof source>
export interface AdminIdentity { id: string, name: string | null }

export interface Activity {
  users: number
  guests: number
  sessions: number
  views: number
  requests: number
  errors: number
}

export interface Overview {
  kind: 'overview'
  insights?: OverviewInsights
  totals: Activity & {
    active: number
    returning: number
    apiErrors: number
    apiP95: number | null
    readyP95: number | null
    readySamples: number
  }
  trend: (Activity & { time: string, apiErrors?: number })[]
  usage: {
    operation: string
    screen: string | null
    hits: number
    visitors: number
  }[]
  platforms: { platform: string, views: number, visitors: number }[]
}

export interface VisitorGeo {
  countryCode: string
  city: string | null
  /** When the server received the event, independent of the last screen. */
  observedAt: string
}

export interface VisitorEnvironment {
  observedAt: string
  geo?: VisitorGeo | null
  platform: string
  os: string | null
  browser: string | null
  release: string | null
  timeZone: string | null
  language: string | null
  screen: string | null
}

export interface Visitor {
  userId: string | null
  guestId: string | null
  name: string | null
  avatarUrl?: string | null
  environment?: VisitorEnvironment
  firstSeen: string
  lastSeen: string
  sessions: number
  activeDays: number
  views: number
  requests: number
  errors: number
}
export interface Visitors {
  kind: 'visitors'
  items: Visitor[]
  more: boolean
}

export interface EventRow {
  occurredAt?: string
  release?: string | null
  browser?: string | null
  os?: string | null
  queueSize?: number | null
  dbVersion?: number | null
  cls?: number | null
  lastSyncAt?: string | null
  stack?: string | null
  id: number
  createdAt: string
  userId: string | null
  guestId: string | null
  sessionId: string | null
  source: Source
  operation: string
  screen: string | null
  platform: string | null
  durationMs: number | null
  status: number | null
  code: string | null
  failed: boolean
  bytes: number | null
}
export interface Events {
  kind: 'events'
  visitor: Visitor | null
  sessions: {
    id: string
    geo?: VisitorGeo | null
    firstSeen: string
    lastSeen: string
    platform: string | null
    views: number
    requests: number
    errors: number
  }[]
  items: EventRow[]
  more: boolean
}

export interface Operation {
  source: Source
  operation: string
  screen: string | null
  hits: number
  visitors: number
  errors: number
  p50: number | null
  p95: number | null
  p99?: number | null
  max: number | null
  bytes: number | null
}
export interface PerformanceReport {
  kind: 'performance'
  operations: Operation[]
  layoutShift?: { p75: number | null, hits: number }
  network?: { requests: number, failures: number, timeouts: number, bytes: number, rps: number }
  failures: {
    source: Source
    operation: string
    code: string | null
    status: number | null
    hits: number
    visitors: number
    lastSeen: string
  }[]
}

export interface Adoption {
  kind: 'adoption'
  /** Distinct account and guest IDs with a page view during the period. */
  viewers?: number
  actions: {
    operation: string
    hits: number
    users: number
    guests: number
    errors: number
    /** Viewers with at least one successful call of this operation. */
    activeVisitors?: number
  }[]
  returns: { day: number, eligibleUsers: number, returnedUsers: number, eligibleGuests: number, returnedGuests: number }[]
}

/** Global ingestion state at response time, independent of the selected report window. */
export interface ReportFreshness {
  telemetryCutoff?: string
  earlierEvents?: boolean
  attention?: { incidents: number, regressions: number | null, budgetExceeded: boolean | null }
  generatedAt: string
  lastReceivedAt: string | null
  enabled: boolean
}

export type ReportResponse = Report & { freshness?: ReportFreshness }

export type Report = SessionsReport | IssuesReport | SyncReport | ReleasesReport | InfrastructureReport | AlertsReport | IncidentsReport
  | RetentionReport | FunnelsReport | TripsReport | AiReport | { kind: 'settings', enabled: boolean, retentionDays: number }
  | Adoption | Overview | Visitors | Events | PerformanceReport | (SystemReport & {
    kind: 'system'
    recorder: {
      enabled: boolean
      pending: number
      duplicates?: number
      overflow?: number
      writeFailures?: number
      dropped: number
      stored: number
      retentionDays: number
    }
  })
