import type { Actor, EventRow, Source, Visitor, VisitorGeo } from './admin'
import type { ContentReport } from './admin-content'
import { z } from 'zod'
import { adminReason } from './admin-monitoring'

export const dateWindowSchema = z.strictObject({ from: z.iso.date(), to: z.iso.date() })
  .refine(({ from, to }) => from >= '2000-01-01' && from <= to && Date.parse(to) - Date.parse(from) < 90 * 86400000)

export type DateWindow = z.infer<typeof dateWindowSchema>
export const issueStates = ['new', 'investigating', 'resolved', 'ignored'] as const
export const issueCommandSchema = z.strictObject({
  eventId: z.int().positive(),
  state: z.enum(issueStates),
  revision: z.iso.datetime().nullable(),
  reason: adminReason.optional(),
})
export type IssueCommand = z.infer<typeof issueCommandSchema>
export interface FailureGroup {
  source: Source
  operation: string
  code: string | null
  status: number | null
  hits: number
  visitors: number
  firstSeen: string
  lastSeen: string
  /** Highest insertion ID for status updates, including later offline deliveries. */
  eventId: number
  /** Most recent occurrence, from the same row as lastActor and sessionId. */
  lastEventId?: number
  releaseCounts: { release: string | null, hits: number }[]
  daily: { date: string, hits: number }[]
  stack: string | null
  lastActor?: Actor
  sessionId: string | null
  state: IssueCommand['state']
  regressed: boolean
  updatedBy?: string | null
  delayed?: { occurredAt: string, receivedAt: string, release: string | null }
  revision: string | null
}

export interface IssuesReport {
  kind: 'issues'
  groups: FailureGroup[]
  more: boolean
}

export interface VisitSession {
  actor: Actor
  id: string
  geo?: VisitorGeo | null
  name: string | null
  first: string
  last: string
  events: number
  views: number
  errors: number
  platform: string | null
  os: string | null
  browser: string | null
  release: string | null
}

export interface VisitorPlace extends VisitorGeo {
  firstSeen: string
  /** Public city centre from the local gazetteer, never a device location. */
  center: { lat: number, lng: number } | null
}

export interface VisitorProfile {
  summary: Visitor
  sync?: { deviceId: string, lastSyncAt: string | null, queueSize: number | null, observedAt: string }[]
  latestSessionId?: string
  latestFailure?: EventRow
  geography?: { history: VisitorPlace[], more: boolean }
  first: string
  last: string
  registeredAt: string | null
  account: {
    trips: number
    posts?: number
    activities: number
    participants: number
    storageBytes: number
    aiRequests: number
    tokens: number
  } | null
  devices: { platform: string | null, os: string | null, browser: string | null, release: string | null, last: string }[]
  links: { actor: Actor, sessionId: string, time: string }[]
  activity: { day: string, events: number, errors: number, views: number }[]
  failures: { operation: string, code: string | null, hits: number }[]
}

export interface SessionsReport {
  kind: 'sessions'
  content?: ContentReport
  profile?: VisitorProfile
  items: VisitSession[]
  more: boolean
  timeline: EventRow[]
  moreEvents: boolean
}
