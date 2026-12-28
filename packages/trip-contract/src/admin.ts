import type { SystemReport } from './system-report'
import { z } from 'zod'

export const periods = [1, 7, 30, 90] as const
const days = z.literal(periods)
const source = z.enum(['client', 'http', 'trpc'])
const actor = z.strictObject({ kind: z.enum(['user', 'guest']), id: z.uuid() })
export const pageSize = 25
export const reportQuerySchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('overview'), days }),
  z.strictObject({ kind: z.literal('adoption'), days }),
  z.strictObject({ kind: z.literal('performance'), days }),
  z.strictObject({ kind: z.literal('system'), days }),
  z.strictObject({
    kind: z.literal('visitors'),
    days,
    activeOnly: z.boolean().optional(),
    audience: z.enum(['all', 'user', 'guest']),
    search: z.string().trim().max(80),
    page: z.int().min(1).max(100_000),
    sort: z.enum(['recent', 'views', 'errors', 'sessions']),
  }),
  z.strictObject({
    kind: z.literal('events'),
    days,
    source: source.optional(),
    errors: z.boolean(),
    operation: z.string().min(1).max(140).optional(),
    screen: z.string().max(50).optional(),
    actor: actor.optional(),
    sessionId: z.uuid().optional(),
    before: z.int().positive().optional(),
  }),
])

export type ReportQuery = z.infer<typeof reportQuerySchema>
export type Period = z.infer<typeof days>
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
  totals: Activity & {
    active: number
    returning: number
    apiErrors: number
    apiP95: number | null
    readyP95: number | null
    readySamples: number
  }
  trend: (Activity & { time: string })[]
  usage: {
    operation: string
    screen: string | null
    hits: number
    visitors: number
  }[]
  platforms: { platform: string, views: number, visitors: number }[]
}

export interface Visitor {
  userId: string | null
  guestId: string | null
  name: string | null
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
  max: number | null
  bytes: number | null
}
export interface PerformanceReport {
  kind: 'performance'
  operations: Operation[]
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
  actions: { operation: string, hits: number, users: number, guests: number, errors: number }[]
  returns: { day: number, eligibleUsers: number, returnedUsers: number, eligibleGuests: number, returnedGuests: number }[]
}

export type Report = Adoption | Overview | Visitors | Events | PerformanceReport | (SystemReport & {
  kind: 'system'
  recorder: {
    enabled: boolean
    pending: number
    dropped: number
    stored: number
    retentionDays: number
  }
})
