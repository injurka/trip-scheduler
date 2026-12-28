export interface SystemReport {
  capturedAt: string
  since: string
  process: {
    uptimeSeconds: number
    rssBytes: number
    heapUsedBytes: number
    /** 100% corresponds to one CPU core. */
    cpuPercent: number
  }
  database: {
    sizeBytes: number
    pingMs: number
    poolTotal: number
    poolIdle: number
    poolWaiting: number
    poolMax: number
  }
  product: {
    users: number
    newUsers: number
    trips: number
    newTrips: number
    publicTrips: number
    completedTrips: number
    plannedTrips: number
    draftTrips: number
    activities: number
    posts: number
    comments: number
    memories: number
  }
  storage: {
    usedBytes: number
    quotaBytes: number
    usersAtLimit: number
    cleanupPending: number
    cleanupRetries: number
    /** Media still attached to trips and posts. Period figures use creation time. */
    media: {
      placement: 'route' | 'memories' | 'notes' | 'documents' | 'post'
      files: number
      bytes: number
      newFiles: number
      newBytes: number
    }[]
  }
  ai: {
    model: string
    requests: number
    users: number
    inputTokens: number
    outputTokens: number
    /** Calculated at current model rates, not a billing record. */
    estimatedUsd: number
  }[]
}
