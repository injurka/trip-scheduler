import type { ClientEvent, TelemetryBatch } from '@injurka/trip-contract/telemetry'
import { clientEventSchema } from '@injurka/trip-contract/telemetry'
import { v4 } from 'uuid'
import { isAppOnline } from '~/shared/lib/connectivity'
import { SERVER_URL } from '~/shared/lib/env'
import { createBuffer } from './buffer'
import { batchEnvironment, safeStack, sameEnvironment } from './environment'
import { currentSessionId, diagnosticDevice, telemetryEnabled, telemetryOwner, telemetryPlatform } from './identity'

type Headers = Record<string, string>
type TimedEvent = Extract<ClientEvent, { durationMs: number }>
export type Screen = TimedEvent['screen']
type ErrorCode = Extract<ClientEvent, { name: 'client.error' }>['code']
type Diagnostic = Extract<ClientEvent, { deviceId: string }>
type Details<T> = T extends Diagnostic ? Omit<T, 'screen' | 'deviceId'> : never
export type DiagnosticDetails = Details<Diagnostic>

function sameIdentity(previous: Headers, current: Headers) {
  return previous['x-session-id'] === current['x-session-id']
    && previous.Authorization === current.Authorization
    && previous['x-guest-id'] === current['x-guest-id']
}

function matchesSession(headers: Headers, session?: string) {
  const id = headers['x-session-id']

  return !!id && (!session || id === session)
}

function legacyBatch(body: TelemetryBatch) {
  const { timeZone: _zone, language: _language, ...base } = body
  const compatible = body.events.filter(event => event.name !== 'content.view' && event.name !== 'content.section'
    && !(event.name === 'trip.section' && event.screen === 'memories'))

  if (!compatible.length || (!body.timeZone && !body.language && compatible.length === body.events.length && !compatible.some(event => 'bytes' in event)))
    return

  base.events = compatible.map((event) => {
    if (!('bytes' in event))
      return event

    const { bytes: _bytes, ...timing } = event

    return timing
  })

  return base
}

async function send(headers: Headers, body: TelemetryBatch): Promise<boolean> {
  if (!isAppOnline())
    return false

  try {
    // Do not observe this request via onlineFetch: a reporting outage must never report itself.
    const response = await fetch(`${SERVER_URL}/api/telemetry`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
      keepalive: true,
      signal: globalThis.AbortSignal?.timeout?.(15_000),
      body: JSON.stringify(body),
    })

    // Older APIs reject an entire mixed batch. Keep compatible events and their IDs on the one retry.
    if (response.status === 400) {
      const fallback = legacyBatch(body)

      return fallback ? send(headers, fallback) : true
    }

    // Discard permanently invalid payloads. Leave credentials and retries to the normal app lifecycle.
    return response.ok || [400, 413, 415].includes(response.status)
  }
  catch {
    return false
  }
}

export function createReporter(getHeaders: () => Headers) {
  const buffer = createBuffer()
  let batch: { headers: Headers, owner?: string, body: TelemetryBatch } | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let draining = false
  const lastError = new Map<ErrorCode | 'network', number>()

  async function resume() {
    if (!telemetryEnabled || draining || !isAppOnline())
      return

    const owner = telemetryOwner(getHeaders())

    if (!owner)
      return

    draining = true

    try {
      for (const { body, sessionId } of buffer.pending(owner)) {
        // Recheck identity after every await. Use the current credential with the original session.
        const headers = getHeaders()

        if (telemetryOwner(headers) !== owner || !await send({ ...headers, 'x-session-id': sessionId }, body))
          break

        buffer.remove(body)
      }
    }
    finally {
      draining = false
    }
  }

  function flush() {
    clearTimeout(timer)
    const pending = batch
    batch = undefined

    if (!pending)
      return

    const { body } = pending

    function defer() {
      if (pending?.owner)
        buffer.add({ owner: pending.owner, sessionId: pending.headers['x-session-id'], body })
    }

    if (!isAppOnline()) {
      defer()

      return
    }

    void send(pending.headers, body).then((done) => {
      if (!done)
        defer()
      else if (pending.owner)
        void resume()
    })
  }

  function record(event: ClientEvent, session?: string) {
    if (!telemetryEnabled)
      return

    const headers = getHeaders()

    if (!matchesSession(headers, session))
      return

    const safe = clientEventSchema.safeParse({ ...event, occurredAt: Date.now(), clientEventId: v4() }).data

    if (!safe)
      return

    const current = batchEnvironment(telemetryPlatform())

    if (batch && (!sameIdentity(batch.headers, headers) || !sameEnvironment(batch.body, current)))
      flush()

    if (!batch) {
      batch = { headers, owner: telemetryOwner(headers), body: { ...current, events: [] } }
      timer = setTimeout(flush, 1500)
    }

    batch.body.events.push(safe)

    if (!isAppOnline() || batch.body.events.length >= 20)
      flush()
  }

  function timing(
    name: TimedEvent['name'],
    screen: Screen,
    ms: number,
    session?: string,
    bytes?: number,
  ) {
    if (!Number.isFinite(ms) || ms < 0 || ms > 600_000)
      return

    const event: TimedEvent = { name, screen, durationMs: Math.round(ms) }

    if (event.name === 'page.load' && bytes !== undefined && Number.isSafeInteger(bytes) && bytes > 0)
      event.bytes = bytes

    record(event, session)
  }

  // A deferred load or paint callback must not attribute an old page to the next user.
  function pageTiming(screen: Screen) {
    const session = getHeaders()['x-session-id']

    return (name: TimedEvent['name'] | 'page.cls', value: number, bytes?: number) => {
      if (!session)
        return

      if (name === 'page.cls') {
        record({ name, screen, cls: value }, session)
      }
      else {
        timing(
          name,
          screen,
          value,
          session,
          bytes,
        )
      }
    }
  }

  function throttled(code: ErrorCode | 'network') {
    const previous = lastError.get(code)

    if (previous !== undefined && Date.now() - previous < 1000)
      return true

    lastError.set(code, Date.now())

    return false
  }

  function error(screen: Screen, code: ErrorCode, cause?: unknown) {
    if (!throttled(code))
      record({ name: 'client.error', screen, code, stack: safeStack(cause) })
  }

  function observeRequest(screen: Screen) {
    const session = currentSessionId()

    return (code: 'timeout' | 'fetch') => {
      if (session && !throttled('network'))
        record({ name: 'network.error', screen, code }, session)
    }
  }

  function diagnostic(screen: Screen, details: DiagnosticDetails, accountId?: string) {
    const headers = getHeaders()
    const owner = telemetryOwner(headers)

    if (!owner || (accountId && owner !== `user:${accountId}`))
      return

    const deviceId = diagnosticDevice(owner)

    if (deviceId)
      record({ ...details, screen, deviceId }, headers['x-session-id'])
  }

  return {
    record,
    timing,
    pageTiming,
    error,
    observeRequest,
    diagnostic,
    flush,
    resume,
  }
}

export type Reporter = ReturnType<typeof createReporter>
