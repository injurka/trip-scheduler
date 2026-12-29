import type { ReportFreshness, ReportQuery } from '@injurka/trip-contract/admin'
import { calendarStart } from '@injurka/trip-contract/admin'

export function quiet(freshness?: ReportFreshness) {
  return !!freshness?.enabled && !!freshness.lastReceivedAt
    && Date.parse(freshness.generatedAt) - Date.parse(freshness.lastReceivedAt) >= 60 * 60_000
}

export function coverage(query: ReportQuery, freshness?: ReportFreshness) {
  if (!freshness?.telemetryCutoff || ['settings', 'system'].includes(query.kind))
    return
  const limit = Date.parse(freshness.telemetryCutoff)
  const now = new Date(freshness.generatedAt)
  const from = query.range ? Date.parse(query.range.from) : calendarStart(now, query.days).getTime()
  const to = query.range ? Date.parse(query.range.to) + 86400000 - 1 : now.getTime()
  const window = query.kind === 'events' && query.window
  const start = window ? Math.max(Date.parse(window.from), from) : from
  const end = window ? Math.min(Date.parse(window.to), to) : to
  if (start > end)
    return 'outside'
  if (end < limit)
    return freshness.earlierEvents && !['alerts', 'incidents', 'infrastructure'].includes(query.kind) ? 'partial' : 'unavailable'
  if (start < limit)
    return 'partial'
}
