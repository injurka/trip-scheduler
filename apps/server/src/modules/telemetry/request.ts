import type { TRPCError } from '@trpc/server'
import type { Context } from 'hono'
import type { TelemetryEvent } from './recorder'
import { browserSchema, osSchema, releaseSchema, telemetryBatchSchema } from '@injurka/trip-contract/telemetry'
import { getHTTPStatusCodeFromError } from '@trpc/server/http'
import { routePath } from 'hono/route'
import { z } from 'zod'
import { recorder } from './recorder'

declare module 'hono' {
  interface ContextVariableMap {
    authenticatedUserId?: string
    uploadBytes?: number
  }
}

const identifier = z.uuidv4()

function readId(value: string | null) {
  return value && identifier.safeParse(value).success ? value.toLowerCase() : null
}

export function requestActor(headers: Headers, userId?: string | null) {
  return {
    userId: userId ?? null,
    guestId: userId || headers.has('authorization') ? null : readId(headers.get('x-guest-id')),
    sessionId: readId(headers.get('x-session-id')),
  }
}

interface RequestResult {
  source: 'trpc' | 'http'
  operation: string
  durationMs: number
  status: number
  code?: string
  bytes?: number
}

function requestEvent(c: Context, userId: string | undefined, result: RequestResult): TelemetryEvent {
  const headers = c.req.raw.headers
  const platform = headers.get('x-platform')
  return {
    ...requestActor(headers, userId),
    ...result,
    platform: platform ? telemetryBatchSchema.shape.platform.safeParse(platform).data : null,
    release: releaseSchema.safeParse(headers.get('x-release')).data,
    os: osSchema.safeParse(headers.get('x-os')).data,
    browser: browserSchema.safeParse(headers.get('x-browser')).data,
    failed: result.status >= 400,
    durationMs: Math.max(0, Math.round(result.durationMs)),
  }
}

export function observeTrpc(c: Context, userId: string | undefined, operation: string, durationMs: number, error?: TRPCError, target = recorder, linkedUserId?: string) {
  if (!target.enabled || (operation === 'user.deleteAccount' && !error))
    return
  const event = requestEvent(c, userId, {
    source: 'trpc',
    operation,
    durationMs,
    status: error ? getHTTPStatusCodeFromError(error) : 200,
    code: error?.code,
  })
  if (!error && event.guestId && event.sessionId && (operation === 'user.signIn' || operation === 'user.verifyEmail'))
    event.linkedUserId = linkedUserId
  target.enqueue([event])
}

export function observeHttp(c: Context, durationMs: number, target = recorder) {
  // Only use Hono's registered path. Query strings and dynamic segments can contain credentials.
  const operation = routePath(c)
  if (target.enabled && /^\/api\/(?:upload|llm|obsidian)(?:\/|$)/.test(operation)) {
    const status = c.res.status
    target.enqueue([requestEvent(c, c.get('authenticatedUserId'), {
      source: 'http',
      operation,
      durationMs,
      status,
      code: status >= 400 ? `HTTP_${status}` : undefined,
      bytes: c.get('uploadBytes'),
    })])
  }
  return operation
}
