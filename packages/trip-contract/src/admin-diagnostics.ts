export interface SyncReport {
  kind: 'sync'
  asOf?: string
  totals: {
    offline: number
    online: number
    storageErrors: number
    networkErrors: number
    failures: number
    retries: number
    conflicts: number
    recovered: number
    successes: number
    lastSyncAt: string | null
    devices: number
    queuedDevices: number
    pending: number
  }
  devices: {
    deviceId: string
    userId: string | null
    guestId: string | null
    platform: string | null
    release: string | null
    dbVersion: number | null
    queueSize: number | null
    queueAt?: string | null
    previousQueue?: number | null
    lastSyncAt: string | null
    lastSeen: string
    operation: string
    code: string | null
    failures: number
    retries: number
    recovered: number
  }[]
}

export interface ReleasesReport {
  kind: 'releases'
  releases: {
    release: string
    lastSeen: string
    visitors: number
    sessions: number
    failedSessions: number
    errors: number
    networkErrors: number
    requests: number
    apiErrors: number
    apiP95: number | null
    readyP95: number | null
    readySamples: number
    apiSamples?: number
    fcpSamples?: number
    lcpSamples?: number
    inpSamples?: number
    clsSamples?: number
    fcp: number | null
    lcp: number | null
    inp: number | null
    cls: number | null
  }[]
}
