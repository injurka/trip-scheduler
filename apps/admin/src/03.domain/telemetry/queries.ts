import type { ReportQuery } from '@injurka/trip-contract/admin'

export type VisitorQuery = Extract<ReportQuery, { kind: 'visitors' }>
export type EventQuery = Extract<ReportQuery, { kind: 'events' }>
export type EventFilter = Partial<Omit<EventQuery, 'kind' | 'days' | 'before' | 'range'>>
export type VisitorFilter = Omit<VisitorQuery, 'kind' | 'days' | 'range'>
export type SessionsQuery = Extract<ReportQuery, { kind: 'sessions' }>
export type SessionFilter = Partial<Omit<SessionsQuery, 'kind' | 'days' | 'range'>>
export type IssuesQuery = Extract<ReportQuery, { kind: 'issues' }>
