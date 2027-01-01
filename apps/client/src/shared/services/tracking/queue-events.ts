import type { NativeTrackingHealth } from './native-location'
import { calendarDayBounds } from '@limiteddissolve/track-processing'
import { trackingOwner } from './tracking-owner'

interface QueueChange {
  owner: string
  from: number
  to: number
}

export function notifyQueueChange(owner: string | null, timestamps: (number | null | undefined)[]) {
  if (!owner || owner !== trackingOwner())
    return

  let from = Infinity
  let to = -Infinity

  for (const timestamp of timestamps) {
    if (timestamp == null || !Number.isFinite(timestamp) || timestamp <= 0)
      continue

    from = Math.min(from, timestamp)
    to = Math.max(to, timestamp)
  }

  const now = Date.now()
  const detail: QueueChange = {
    owner,
    from: Number.isFinite(from) ? from : now,
    to: Number.isFinite(to) ? to : now,
  }
  window.dispatchEvent(new CustomEvent('tracking-queue-changed', { detail }))
}

export function affectsTrackDay(
  event: Event,
  day: string,
  zone: string,
  owner?: string,
) {
  const { detail } = event as CustomEvent<QueueChange>
  const { from, to } = calendarDayBounds(day, zone)

  if (!detail)
    return Date.now() >= from.getTime() && Date.now() < to.getTime()

  return detail.owner === trackingOwner() && (!owner || owner === detail.owner)
    && detail.from < to.getTime() && detail.to >= from.getTime()
}

function queueLength(health: NativeTrackingHealth | null) {
  return health?.unsentCount ?? 0
}

export function nativeQueueChanges(owner: string | null, previous: NativeTrackingHealth | null, health: NativeTrackingHealth) {
  if (health.lastSavedTsUtc && previous?.lastSavedTsUtc !== health.lastSavedTsUtc)
    notifyQueueChange(owner, [health.lastSavedTsUtc])

  const drained = queueLength(previous) > queueLength(health)
  const synced = Boolean(health.lastSyncAt && previous?.lastSyncAt !== health.lastSyncAt)

  if (drained || synced) {
    notifyQueueChange(owner, [
      previous?.oldestPendingTsUtc,
      health.oldestPendingTsUtc ?? health.lastSavedTsUtc,
    ])
  }

  return synced
}
