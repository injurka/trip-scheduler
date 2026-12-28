import type { TelemetryEvent } from './recorder'
import { telemetryBatchSchema } from '@injurka/trip-contract/telemetry'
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

    const { platform, events } = result.data
    const key = actor.userId ? `u:${actor.userId}` : `g:${actor.guestId}`
    if (!limit.allowEvents(key, events.length))
      return c.body(null, 429)

    const rows = events.map((event): TelemetryEvent => ({
      ...actor,
      source: 'client',
      operation: event.name,
      platform,
      screen: event.screen,
      durationMs: 'durationMs' in event ? event.durationMs : null,
      failed: event.name === 'client.error',
      code: 'code' in event ? event.code : null,
    }))
    return target.enqueue(rows) ? c.body(null, 202) : c.body(null, 503)
  })
}
