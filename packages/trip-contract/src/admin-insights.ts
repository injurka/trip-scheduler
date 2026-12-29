/** All calendar dates and buckets in these reports use UTC. */
export interface OverviewMetrics {
  registrations: number
  trips: number
  sessionMs: number | null
  dau: number
  wau: number
  mau: number
}

export interface OverviewInsights extends OverviewMetrics {
  telemetryCutoff: string
  start: string
  end: string
  compareStart: string
  compareEnd: string
  previous: OverviewMetrics & {
    visitors: number
    views: number
    requests: number
    errors: number
    readyP95: number | null
  }
  trend: {
    time: string
    registrations: number
    trips: number
    sessionMs: number | null
    readyP95: number | null
  }[]
  heatmap: { weekday: number, hour: number, views: number }[]
  problems: {
    operation: string
    source: 'client' | 'trpc' | 'http'
    hits: number
    visitors: number
    lastSeen: string
  }[]
}

export interface RetentionReport {
  kind: 'retention'
  horizons: number[]
  cohorts: {
    date: string
    users: number
    guests: number
    returns: ({ users: number, guests: number } | null)[]
  }[]
}

export interface FunnelsReport {
  kind: 'funnels'
  /** Object-level conversions. Legacy requests without a correlation ID are excluded. */
  outcomes?: {
    publication: { starts: number, tracked: number, completed: number }
    generation: { starts: number, tracked: number, completed: number }
  }
  funnels: {
    name: string
    steps: { operation: string, screen?: string, visitors: number }[]
    segments?: { dimension: 'platform' | 'release', value: string, started: number, converted: number }[]
  }[]
  openings: {
    operation: 'page.view' | 'trip.section'
    screen: string
    hits: number
    visitors: number
    withoutAction: number
  }[]
  features: {
    operation: string
    hits: number
    visitors: number
    errors: number
  }[]
}

export interface TripsReport {
  kind: 'trips'
  total: number
  authors: number
  shared: number
  published: number
  activation?: {
    source: TripsReport['sources'][number]['source']
    eligible: number
    eligibleDay?: number
    withActivityDay?: number
    withActivity: number
    returned: number
    immature: number
    unknown: number
  }[]
  sources: {
    source: 'manual' | 'import' | 'ai' | 'unknown'
    count: number
    draft: number
    planned: number
    completed: number
    authors: number
    days: number
    activities: number
  }[]
}

interface Usage {
  requests: number
  users: number
  inputTokens: number
  outputTokens: number
  estimatedUsd: number
}

interface Attempts {
  attempts: number
  errors: number
  fallback: number
  retry: number
  repair: number
  averageMs: number | null
  p95: number | null
}

export interface AiReport {
  kind: 'ai'
  budget?: { enabled: boolean, dailyUsd: number }
  generations?: {
    started: number
    done: number
    failed: number
    needsInput: number
    pending: number
    withUsage: number
    terminalUsd: number
    unsuccessfulUsd: number
    perSuccessUsd: number | null
  }
  current: {
    asOf: string
    todayUsd: number
    weekUsd: number
    monthUsd: number
    forecastUsd: number | null
  }
  totals: Usage
  models: (Usage & { model: string })[]
  features: (Usage & { operation: string })[]
  trend: { date: string, estimatedUsd: number, requests: number }[]
  provider: Attempts
  providerModels: (Attempts & { model: string })[]
  failures: { model: string, errorCode: string, hits: number, lastSeen: string }[]
}
