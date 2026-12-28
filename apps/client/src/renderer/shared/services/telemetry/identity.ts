import type { TelemetryBatch } from '@injurka/trip-contract/telemetry'
import { v4, validate, version } from 'uuid'
import { isMobile, isMobileApp, isTauri } from '~/shared/lib/env'

const GUEST_KEY = 'trip-scheduler:guest-id'
const SESSION_KEY = 'trip-scheduler:telemetry-session'
const IDLE_TIMEOUT = 30 * 60_000

interface Session {
  id: string
  owner: string
  lastSeen: number
}

export const telemetryEnabled = import.meta.env.VITE_TELEMETRY_ENABLED !== 'false'
  && import.meta.env.MODE !== 'mock'
  && import.meta.env.VITE_MOCK_API !== 'true'

export function telemetryPlatform(): TelemetryBatch['platform'] {
  if (isMobileApp)
    return /android/i.test(navigator.userAgent) ? 'android' : 'ios'

  if (isTauri)
    return 'tauri'

  if (typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches)
    return 'pwa'

  return isMobile ? 'mobile-web' : 'web'
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && validate(value) && version(value) === 4
}

let guestId: string | undefined
let session: Session | undefined

function getGuestId() {
  try {
    const saved = localStorage.getItem(GUEST_KEY)

    if (isId(saved))
      return saved

    const id = guestId ?? v4()
    localStorage.setItem(GUEST_KEY, id)
    guestId = undefined

    return id
  }
  catch {
    // Private browsing may block either access to storage or only writes.
    guestId ??= v4()
  }

  return guestId
}

function readSession(): Session | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null')

    if (isId(saved?.id) && typeof saved.owner === 'string' && Number.isFinite(saved.lastSeen))
      return saved
  }
  catch { /* Continue with an in-memory session. */ }
}

function sessionId(owner: string) {
  const now = Date.now()
  session ??= readSession()

  if (!session || session.owner !== owner || now < session.lastSeen || now - session.lastSeen >= IDLE_TIMEOUT)
    session = { id: v4(), owner, lastSeen: now }

  session.lastSeen = now

  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  }
  catch { /* Reloading a tab without storage starts a new session. */ }

  return session.id
}

/** The server resolves accounts from Authorization. Never send a guest ID alongside a token. */
export function telemetryHeaders(token?: string | null, userId?: string | null): Record<string, string> {
  const headers: Record<string, string> = {}

  if (!telemetryEnabled || (!token && userId))
    return headers

  try {
    const guest = token ? null : getGuestId()
    const owner = guest ? `guest:${guest}` : `user:${userId ?? 'pending'}`
    headers['x-session-id'] = sessionId(owner)
    headers['x-platform'] = telemetryPlatform()

    if (guest)
      headers['x-guest-id'] = guest
  }
  catch { /* Diagnostics must not prevent API calls on older webviews. */ }

  return headers
}

export function apiHeaders(token?: string | null, userId?: string | null) {
  const headers = telemetryHeaders(token, userId)

  if (token)
    headers.Authorization = `Bearer ${token}`

  return headers
}
