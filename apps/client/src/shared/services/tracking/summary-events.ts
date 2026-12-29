import { trackingOwner, trackingStorageKey } from './tracking-owner'

export function summaryRevision(owner: string | null) {
  try {
    return localStorage.getItem(trackingStorageKey('gps-summary-revision', owner)) ?? ''
  }
  catch {
    return ''
  }
}

export function invalidateSummaries(owner = trackingOwner()) {
  if (!owner || owner !== trackingOwner())
    return

  try {
    localStorage.setItem(trackingStorageKey('gps-summary-revision', owner), String(Date.now()))
  }
  catch {
    // The mounted overview still receives the event when storage is unavailable.
  }

  window.dispatchEvent(new Event('tracking-summaries-changed'))
}
