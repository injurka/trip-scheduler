import type { Actor } from './admin'
import { z } from 'zod'

export const contentQuerySchema = z.strictObject({
  tab: z.enum(['profile', 'trips', 'posts']),
  scope: z.enum(['others', 'all', 'owner']),
  id: z.uuid().optional(),
  page: z.int().positive().max(100_000),
}).refine(query => query.tab !== 'profile' || !query.id)
export type ContentQuery = z.infer<typeof contentQuerySchema>

export interface ContentMetrics {
  views: number
  users: number
  guests: number
  lastSeen: string | null
}

export interface ContentViewer {
  actor: Actor
  name: string | null
  views: number
  firstSeen: string
  lastSeen: string
  sessionId: string | null
}

interface Publication extends ContentMetrics {
  id: string
  title: string
  status: 'draft' | 'planned' | 'completed'
  createdAt: string
}

export interface ContentTrip extends Publication {
  kind: 'trip'
  visibility: 'public' | 'private'
  days: number
  activities: number
  participants: number
}

export interface ContentPost extends Publication {
  kind: 'post'
  likes: number
  saves: number
  comments: number
}

export interface RankedDay extends ContentMetrics {
  tripViewers?: number
  id: string
  number: number
  title: string
  date: string | null
  activities: number
}

export interface TripPopularity {
  sections: (ContentMetrics & { screen: string })[]
  days: RankedDay[]
  daysByVisitors?: RankedDay[]
  moreDays: boolean
}

export interface ContentReport {
  owner: { id: string, name: string | null } | null
  totals: ContentMetrics
  /** Number of current authored items, independent of the report period. */
  count: number
  items: (ContentTrip | ContentPost)[]
  selected?: ContentTrip | ContentPost
  popularity?: TripPopularity
  viewers: ContentViewer[]
  more: boolean
}
