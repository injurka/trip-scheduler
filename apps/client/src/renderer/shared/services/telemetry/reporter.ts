import type { ClientEvent, TelemetryBatch } from '@injurka/trip-contract/telemetry'
import { isAppOnline, onlineFetch } from '~/shared/lib/connectivity'
import { SERVER_URL } from '~/shared/lib/env'
import { telemetryEnabled, telemetryPlatform } from './identity'

type Headers = Record<string, string>
type TimedEvent = Extract<ClientEvent, { durationMs: number }>
export type Screen = TimedEvent['screen']
type ErrorCode = Extract<ClientEvent, { code: string }>['code']

function sameIdentity(previous: Headers, current: Headers) {
  return previous['x-session-id'] === current['x-session-id']
    && previous.Authorization === current.Authorization
    && previous['x-guest-id'] === current['x-guest-id']
}

export function createReporter(getHeaders: () => Headers) {
  let batch: { headers: Headers, events: ClientEvent[] } | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const lastError = new Map<ErrorCode, number>()

  function flush() {
    clearTimeout(timer)
    const pending = batch
    batch = undefined

    if (!pending || !isAppOnline())
      return

    const body: TelemetryBatch = { platform: telemetryPlatform(), events: pending.events }

    // Best effort only. Do not retry, refresh tokens or persist events while offline.
    void onlineFetch(`${SERVER_URL}/api/telemetry`, {
      method: 'POST',
      headers: { ...pending.headers, 'Content-Type': 'application/json' },
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
      keepalive: true,
      body: JSON.stringify(body),
    }).catch(() => {})
  }

  function record(event: ClientEvent, session?: string) {
    if (!telemetryEnabled || !isAppOnline())
      return

    const headers = getHeaders()

    if (!headers['x-session-id'] || (session && headers['x-session-id'] !== session))
      return

    // Snapshot the credentials for each batch, including during sign-in, refresh and logout.
    if (batch && !sameIdentity(batch.headers, headers))
      flush()

    if (!batch) {
      batch = { headers, events: [] }
      timer = setTimeout(flush, 1500)
    }

    batch.events.push(event)

    if (batch.events.length >= 20)
      flush()
  }

  function timing(
    name: TimedEvent['name'],
    screen: Screen,
    ms: number,
    session?: string,
  ) {
    if (Number.isFinite(ms) && ms >= 0 && ms <= 600_000)
      record({ name, screen, durationMs: Math.round(ms) }, session)
  }

  // A deferred load or paint callback must not attribute an old page to the next user.
  function pageTiming(screen: Screen) {
    const session = isAppOnline() && getHeaders()['x-session-id']

    return (name: TimedEvent['name'], ms: number) => {
      if (session) {
        timing(
          name,
          screen,
          ms,
          session,
        )
      }
    }
  }

  function error(screen: Screen, code: ErrorCode) {
    const previous = lastError.get(code)

    if (previous !== undefined && Date.now() - previous < 1000)
      return

    lastError.set(code, Date.now())
    record({ name: 'client.error', screen, code })
  }

  return {
    record,
    timing,
    pageTiming,
    error,
    flush,
  }
}

export type Reporter = ReturnType<typeof createReporter>
