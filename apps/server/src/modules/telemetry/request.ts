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
  const actor = requestActor(headers, userId)
  return {
    ...actor,
    ...(actor.userId || actor.guestId ? c.get('visitorGeo')?.() : null),
    ...result,
    platform: platform ? telemetryBatchSchema.shape.platform.safeParse(platform).data : null,
    release: releaseSchema.safeParse(headers.get('x-release')).data,
    os: osSchema.safeParse(headers.get('x-os')).data,
    browser: browserSchema.safeParse(headers.get('x-browser')).data,
    failed: result.status >= 400,
    durationMs: Math.max(0, Math.round(result.durationMs)),
  }
}

type ProcedureResult = { ok: true, data: unknown } | { ok: false, error: TRPCError }

// A batch shares one HTTP response. Count just this procedure's JSON payload before compression.
function jsonBytes(data: unknown) {
  try {
    const json = JSON.stringify(data)
    return json === undefined ? undefined : Buffer.byteLength(json, 'utf8')
  }
  catch {
    // Let the transport handle non-JSON values without telemetry changing the outcome.
    return undefined
  }
}

export function observeTrpc(c: Context, userId: string | undefined, operation: string, durationMs: number, result: ProcedureResult, target = recorder) {
  if (!target.enabled || (operation === 'user.deleteAccount' && result.ok))
    return
  const event = requestEvent(c, userId, {
    source: 'trpc',
    operation,
    durationMs,
    status: result.ok ? 200 : getHTTPStatusCodeFromError(result.error),
    code: result.ok ? undefined : result.error.code,
    bytes: result.ok ? jsonBytes(result.data) : undefined,
  })
  // Only successful, authenticated server results can link a start to its
  // outcome. A draft can be created long before the post becomes public.
  if (result.ok && userId && result.data && typeof result.data === 'object') {
    const data = result.data
    if (operation === 'aiTrip.generate' && 'jobId' in data && typeof data.jobId === 'string')
      event.resultId = readId(data.jobId)
    if ((operation === 'post.create' || operation === 'post.update') && 'id' in data && typeof data.id === 'string' && 'status' in data) {
      if (operation === 'post.create' || data.status === 'completed')
        event.resultId = readId(data.id)
      if (event.resultId && data.status === 'completed')
        event.code = 'POST_COMPLETED'
    }
  }
  // Only a successful server response can link a guest to an account.
  if (result.ok && event.guestId && event.sessionId && (operation === 'user.signIn' || operation === 'user.verifyEmail')) {
    const login = result.data
    if (login && typeof login === 'object' && 'user' in login
      && login.user && typeof login.user === 'object' && 'id' in login.user && typeof login.user.id === 'string') {
      event.linkedUserId = login.user.id
    }
  }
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
