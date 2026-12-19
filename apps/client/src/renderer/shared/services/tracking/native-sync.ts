import { invoke } from '@tauri-apps/api/core'
import { watch } from 'vue'
import { useConnectivity } from '~/shared/lib/connectivity'
import { isMobileApp, SERVER_URL } from '~/shared/lib/env'
import { trackingService } from '~/shared/services/database/tracking.service'
import { trackingOwner } from './tracking-owner'

/** Serialize mode changes separately from grants so a slow request cannot delay an offline switch. */
export function bindNativeOfflineMode(onResume: () => void, onError: (message: string | null) => void) {
  const { forcedOffline } = useConnectivity()
  let pending = Promise.resolve()
  let last: boolean | undefined

  return watch(forcedOffline, (value) => {
    const resume = last === true && !value
    last = value
    pending = pending.then(async () => {
      try {
        await invoke('tracking_set_offline', { offline: value })
        onError(null)

        if (resume && !forcedOffline.value)
          onResume()
      }
      catch {
        onError('Android не подтвердил режим сети. Остановите запись GPS и проверьте настройки.')
      }
    })
  }, { immediate: true, flush: 'sync' })
}

let active: Promise<void> | null = null
let configuredOwner: string | null = null
let revision = 0
let configuration = Promise.resolve()
function apply(config: Record<string, unknown> | null) {
  configuration = configuration
    .catch(() => {})
    .then(async () => {
      await invoke('tracking_configure', { config })
    })

  return configuration
}

if (isMobileApp && typeof window !== 'undefined') {
  window.addEventListener('tracking-owner-changed', () => {
    revision++
    configuredOwner = null
    void apply(null).catch(() => {})
  })
}

/** Scoped native key is independent of rotating browser access/refresh tokens. */
export async function ensureNativeTrackingSync() {
  if (!isMobileApp || !trackingOwner())
    return

  if (active)
    return active

  const ownerId = trackingOwner()!
  const version = revision
  active = (async () => {
    const health = await invoke<{
      ownerId?: string
      nativeSyncConfigured?: boolean
      nativeNeedsAuth?: boolean
    }>('tracking_check_permissions')

    if (
      health.nativeSyncConfigured
      && health.ownerId === ownerId
      && !health.nativeNeedsAuth
    ) {
      configuredOwner = ownerId

      return
    }

    if (configuredOwner === ownerId && !health.nativeNeedsAuth)
      return

    let deviceId = localStorage.getItem('tripscheduler-gps-device')

    if (!deviceId) {
      deviceId = crypto.randomUUID()
      localStorage.setItem('tripscheduler-gps-device', deviceId)
    }

    const credential = await trackingService.grantNativeSync(deviceId)

    if (trackingOwner() !== ownerId || version !== revision)
      return

    await apply({
      ownerId,
      serverUrl: SERVER_URL,
      syncToken: credential.syncToken,
    })
    configuredOwner = ownerId
  })().finally(() => {
    active = null
  })

  return active
}
