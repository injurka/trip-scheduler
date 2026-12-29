import { computed, readonly, ref } from 'vue'

const STORAGE_KEY = 'trip-scheduler:forced-offline'

function readPreference(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === 'true'
  }
  catch {
    return false
  }
}

function isNetworkOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

const forcedOffline = ref(readPreference())
const networkOnline = ref(isNetworkOnline())
const isOnline = computed(() => networkOnline.value && !forcedOffline.value)

function updateNetworkStatus(online: boolean) {
  networkOnline.value = online

  if (online && forcedOffline.value)
    setForcedOffline(false)
}

function syncNetworkStatus() {
  // Background tabs can miss network events. Focus alone must not undo a manual switch.
  const online = isNetworkOnline()

  if (online !== networkOnline.value)
    updateNetworkStatus(online)
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => updateNetworkStatus(true))
  window.addEventListener('offline', () => updateNetworkStatus(false))
  window.addEventListener('focus', syncNetworkStatus)
  window.addEventListener('pageshow', syncNetworkStatus)
  document.addEventListener('visibilitychange', syncNetworkStatus)
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY || event.key === null)
      forcedOffline.value = readPreference()
  })
}

export function setForcedOffline(value: boolean) {
  forcedOffline.value = value

  try {
    localStorage.setItem(STORAGE_KEY, String(value))
  }
  catch {
    // The current session remains usable when browser storage is unavailable.
  }
}

export function useConnectivity() {
  return { isOnline, forcedOffline: readonly(forcedOffline), setForcedOffline }
}

export function isAppOnline(): boolean {
  return !forcedOffline.value && isNetworkOnline()
}

export function requireAppOnline(): void {
  if (!isAppOnline())
    throw new TypeError('Нет подключения: включён офлайн-режим или сеть недоступна')
}

type NetworkFailure = (kind: 'timeout' | 'fetch') => void
let observeRequest: (() => NetworkFailure) | undefined

export function observeNetworkFailures(observer: () => NetworkFailure) {
  observeRequest = observer

  return () => {
    if (observeRequest === observer)
      observeRequest = undefined
  }
}

/** Check at dispatch time, including retries and requests queued by tRPC batching. */
function guardedFetch(...[input, init]: Parameters<typeof fetch>): Promise<Response> {
  try {
    requireAppOnline()
  }
  catch (error) {
    return Promise.reject(error)
  }

  const failure = observeRequest?.()
  const result = globalThis.fetch(input, init)

  if (!failure)
    return result

  return result.catch((error: unknown) => {
    const name = error instanceof Error ? error.name : undefined

    if (name !== 'AbortError' && (!init?.signal?.aborted || name === 'TimeoutError'))
      failure(name === 'TimeoutError' ? 'timeout' : 'fetch')

    throw error
  })
}

export const onlineFetch = Object.assign(guardedFetch, globalThis.fetch)
