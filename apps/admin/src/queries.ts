import type { ReportQuery } from '@injurka/trip-contract/admin'

export type VisitorQuery = Extract<ReportQuery, { kind: 'visitors' }>
export type EventQuery = Extract<ReportQuery, { kind: 'events' }>
export type EventFilter = Partial<Omit<EventQuery, 'kind' | 'days' | 'before'>>
