import type { TelemetryEvent } from './recorder'
import { bufferTtlMs, telemetryBatchSchema } from '@injurka/trip-contract/telemetry'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { authUtils } from '~/lib/auth.utils'
import { recorder } from './recorder'
import { requestActor } from './request'

// The process limit also bounds memory if guests keep rotating IDs.
class IngestLimit {
  private resetAt = 0
  private requests = 0
  private events = 0
  private counts = new Map<string, number>()

  allowRequest() {
    const now = Date.now()
    if (now >= this.resetAt) {
      this.resetAt = now + 60_000
      this.requests = 0
      this.events = 0
      this.counts.clear()
    }
    return ++this.requests <= 6000
  }

  allowEvents(key: string, count: number) {
    const total = (this.counts.get(key) ?? 0) + count
    if (total > 240 || this.events + count > 18000)
      return false

    this.events += count
    this.counts.set(key, total)
    return true
  }
}

export function createTelemetryController(target = recorder) {
  const limit = new IngestLimit()
  return new Hono().post('/', bodyLimit({ maxSize: 8192 }), async (c) => {
    if (!target.enabled)
      return c.body(null, 204)
    if (!limit.allowRequest())
      return c.body(null, 429)
    if (!/^application\/json(?:;|$)/i.test(c.req.header('content-type') ?? ''))
      return c.body(null, 415)

    const result = telemetryBatchSchema.safeParse(await c.req.json().catch(() => null))
    if (!result.success)
      return c.body(null, 400)

    const auth = c.req.header('authorization')
    const token = auth?.match(/^Bearer (\S+)$/i)?.[1]
    const user = token ? await authUtils.verifyToken(token) : null
    if (auth !== undefined && !user)
      return c.body(null, 401)

    const actor = requestActor(c.req.raw.headers, user?.id)
    if (!actor.sessionId || (!actor.userId && !actor.guestId))
      return c.body(null, 400)

    const { platform, release, os, browser, timeZone, language, events } = result.data
    const now = Date.now()
    const skew = 300_000
    if (events.some(({ occurredAt }) => occurredAt !== undefined && (occurredAt < now - bufferTtlMs - skew || occurredAt > now + skew)))
      return c.body(null, 400)
    const key = actor.userId ? `u:${actor.userId}` : `g:${actor.guestId}`
    if (!limit.allowEvents(key, events.length))
      return c.body(null, 429)

    const geo = c.get('visitorGeo')?.()
    const rows = events.map((event): TelemetryEvent => ({
      ...actor,
      ...geo,
      source: 'client',
      operation: event.name,
      platform,
      release,
      os,
      browser,
      timeZone,
      language,
      clientEventId: event.clientEventId,
      contentId: event.name === 'content.view' || event.name === 'content.section' ? event.contentId : null,
      dayId: event.name === 'content.section' && event.screen === 'day' ? event.dayId : null,
      occurredAt: new Date(Math.min(event.occurredAt ?? now, now)),
      stack: 'stack' in event ? event.stack : null,
      deviceId: 'deviceId' in event ? event.deviceId : null,
      queueSize: 'queueSize' in event ? event.queueSize : null,
      dbVersion: 'dbVersion' in event ? event.dbVersion : null,
      lastSyncAt: 'lastSyncAt' in event && event.lastSyncAt && event.lastSyncAt <= (event.occurredAt ?? now)
        ? new Date(Math.min(event.lastSyncAt, now))
        : null,
      cls: 'cls' in event ? event.cls : null,
      screen: event.screen,
      durationMs: 'durationMs' in event ? event.durationMs : null,
      bytes: event.name === 'page.load' ? event.bytes ?? null : null,
      failed: event.name.endsWith('.error') || event.name === 'sync.conflict',
      code: 'code' in event ? event.code : null,
    }))
    return target.enqueue(rows) ? c.body(null, 202) : c.body(null, 503)
  })
}
