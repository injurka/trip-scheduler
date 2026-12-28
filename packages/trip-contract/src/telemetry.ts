import { z } from 'zod'

export const screens = [
  'root',
  'about',
  'onboarding',
  'useful-links',
  'terms',
  'privacy',
  'oss-licenses',
  'not-found',
  'trip-info',
  'trip-list',
  'sign-in',
  'sign-up',
  'forgot-password',
  'auth-callback',
  'user-profile',
  'user-settings',
  'user-quota',
  'user-storage',
  'post-list',
  'post-create',
  'post-details',
  'post-edit',
  'blog-list',
  'blog-article',
  'blog-create',
  'blog-edit',
  'explore',
  'activity-map',
  'activity-tracking',
  'activity',
  'static',
  'other',
] as const

export const sections = [
  'overview',
  'day',
  'map',
  'bookings',
  'finances',
  'checklist',
  'documents',
  'gallery',
  'notes',
] as const

const durationMs = z.number().int().min(0).max(600_000)
const screen = z.enum(screens)
export const clientEventSchema = z.discriminatedUnion('name', [
  z.strictObject({ name: z.literal('page.view'), screen }),
  z.strictObject({ name: z.literal('trip.section'), screen: z.enum(sections) }),
  z.strictObject({ name: z.enum(['app.ready', 'page.load', 'page.lcp', 'page.ttfb', 'route.change']), screen, durationMs }),
  z.strictObject({ name: z.literal('client.error'), screen, code: z.enum(['runtime', 'promise', 'resource', 'vue', 'router', 'startup']) }),
])

export const telemetryBatchSchema = z.strictObject({
  platform: z.enum(['web', 'mobile-web', 'tauri', 'android', 'ios', 'pwa']),
  events: z.array(clientEventSchema).min(1).max(20),
})
export type ClientEvent = z.infer<typeof clientEventSchema>
export type TelemetryBatch = z.infer<typeof telemetryBatchSchema>
