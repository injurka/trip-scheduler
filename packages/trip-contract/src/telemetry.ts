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
  'memories',
  'notes',
] as const

const durationMs = z.number().int().min(0).max(600_000)
const screen = z.enum(screens)
const timestamp = z.int().min(0).max(8640000000000000)
const envelope = { occurredAt: timestamp.optional(), clientEventId: z.uuidv4().optional() }
const diagnostic = {
  ...envelope,
  screen,
  deviceId: z.uuidv4(),
  dbVersion: z.int().positive().max(65535).optional(),
}
const sync = {
  ...diagnostic,
  queueSize: z.int().min(0).max(2147483647).optional(),
  lastSyncAt: timestamp.optional(),
}

export const releaseSchema = z.string().max(40).regex(/^\d{1,6}\.\d{1,6}\.\d{1,6}(?:-(?:alpha|beta|rc|dev)(?:\.?\d{1,6})?)?$/)
export const osSchema = z.enum(['Windows', 'macOS', 'Linux', 'Android', 'iOS', 'ChromeOS', 'other'])
export const browserSchema = z.enum(['Chrome', 'Firefox', 'Edge', 'Opera', 'Safari', 'Samsung', 'WebView', 'other'])
// Keep only known zone names and the primary language, without locale extensions or regions.
export const timeZoneSchema = z.string().max(64, { abort: true }).regex(/^(?:UTC|[A-Za-z]+(?:\/[\w+-]+){1,2})$/, { abort: true }).refine((timeZone) => {
  try {
    return !!new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone
  }
  catch {
    return false
  }
})
// A browser can know a language name without having date formatting data for it.
let languageNames: Intl.DisplayNames | undefined
export const languageSchema = z.string().regex(/^[a-z]{2,3}$/, { abort: true }).refine((language) => {
  try {
    languageNames ??= new Intl.DisplayNames('en', { type: 'language', fallback: 'none' })
    return !!languageNames.of(language)
  }
  catch {
    return false
  }
})
// Only extension and numeric source positions survive. Never accept names, paths, URLs or messages.
const stack = z.string().max(120).regex(/^(?:js|ts|vue|wasm):\d{1,8}:\d{1,8}(?:\n(?:js|ts|vue|wasm):\d{1,8}:\d{1,8}){0,4}$/)
export const bufferTtlMs = 7 * 86400000
export const clientEventSchema = z.discriminatedUnion('name', [
  z.strictObject({ ...envelope, name: z.literal('page.view'), screen }),
  z.strictObject({ ...envelope, name: z.literal('trip.section'), screen: z.enum(sections) }),
  z.strictObject({ ...envelope, name: z.literal('content.view'), screen: z.enum(['user-profile', 'post-details', 'trip-info']), contentId: z.uuid() }),
  z.strictObject({ ...envelope, name: z.literal('content.section'), screen: z.enum(sections), contentId: z.uuid(), dayId: z.uuid().optional() })
    .refine(event => (event.screen === 'day') === !!event.dayId),
  z.strictObject({ ...envelope, name: z.literal('page.load'), screen, durationMs, bytes: z.int().positive().optional() }),
  z.strictObject({ ...envelope, name: z.enum(['app.ready', 'page.lcp', 'page.ttfb', 'page.inp', 'page.fcp', 'route.change']), screen, durationMs }),
  z.strictObject({ ...envelope, name: z.literal('page.cls'), screen, cls: z.number().min(0).max(1000) }),
  z.strictObject({ ...envelope, name: z.literal('client.error'), screen, code: z.enum(['runtime', 'promise', 'resource', 'vue', 'router', 'startup']), stack: stack.optional() }),
  z.strictObject({ ...envelope, name: z.literal('network.error'), screen, code: z.enum(['timeout', 'fetch']) }),
  z.strictObject({ ...diagnostic, name: z.enum(['offline.start', 'offline.end']), code: z.enum(['manual', 'network']) }),
  z.strictObject({ ...diagnostic, name: z.literal('offline.error'), code: z.enum(['quota', 'read', 'write', 'download']) }),
  z.strictObject({ ...sync, name: z.enum(['sync.queue', 'sync.retry', 'sync.success', 'sync.recovered']), code: z.enum(['gps', 'native']) }),
  z.strictObject({ ...sync, name: z.enum(['sync.error', 'sync.conflict']), code: z.enum(['gps', 'native', 'storage', 'partial', 'network', 'auth', 'conflict']) }),
])

export const telemetryBatchSchema = z.strictObject({
  platform: z.enum(['web', 'mobile-web', 'tauri', 'android', 'ios', 'pwa']),
  release: releaseSchema.optional(),
  os: osSchema.optional(),
  browser: browserSchema.optional(),
  timeZone: timeZoneSchema.optional(),
  language: languageSchema.optional(),
  events: z.array(clientEventSchema).min(1).max(20),
})
export type ClientEvent = z.infer<typeof clientEventSchema>
export type TelemetryBatch = z.infer<typeof telemetryBatchSchema>
