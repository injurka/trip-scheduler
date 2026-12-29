import type { AlertMetric, AlertRule, IncidentDelivery } from '@injurka/trip-contract/admin'
import type { monitoringRules, monitoringSamples } from 'db/monitoring'
import { alertCooldownMinutes, alertMetrics, alertMinRequests } from '@injurka/trip-contract/admin'

type StoredRule = typeof monitoringRules.$inferSelect
type Sample = typeof monitoringSamples.$inferSelect

const thresholds: Record<AlertMetric, number> = {
  errorPercent: 5,
  p95Ms: 1000,
  dropped: 1,
  connectionPercent: 85,
  newErrorVisitors: 5,
  dailyUsd: 10,
}

export function configuredRules(stored: StoredRule[]) {
  return alertMetrics.map((metric) => {
    const saved = stored.find(row => row.metric === metric)
    const rule: AlertRule = saved ?? {
      metric,
      threshold: thresholds[metric],
      enabled: metric !== 'dailyUsd',
      telegram: false,
      revision: 0,
    }
    return { ...rule, updatedAt: saved?.updatedAt ?? null, lastAttempt: saved?.lastAttempt ?? null }
  })
}

export function ruleValue(metric: AlertMetric, sample: Pick<Sample, 'connections' | 'maxConnections' | 'requests' | 'p95Ms' | 'errorPercent' | 'newErrorVisitors' | 'dropped' | 'dailyUsd'>) {
  if (metric === 'connectionPercent')
    return sample.maxConnections ? sample.connections / sample.maxConnections * 100 : null
  if ((metric === 'p95Ms' || metric === 'errorPercent') && (sample.requests ?? 0) < alertMinRequests)
    return null
  return sample[metric]
}

export function deliveryFor(rule: AlertRule & { lastAttempt: Date | null }, now: Date, ready: boolean): IncidentDelivery {
  if (!ready || !rule.enabled || !rule.telegram)
    return 'off'
  if (rule.lastAttempt && now.getTime() - rule.lastAttempt.getTime() < alertCooldownMinutes * 60000)
    return 'suppressed'
  return 'pending'
}
