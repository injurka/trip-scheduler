import type { DateWindow, ReportQuery } from '@injurka/trip-contract/admin'

const day = 86_400_000

function dates(range: DateWindow, now: Date) {
  const start = new Date(range.from)
  const end = new Date(Math.min(Date.parse(range.to) + day - 1, now.getTime()))
  return { start, end }
}

export function reportPeriod(query: ReportQuery, now = new Date()) {
  const today = Date.parse(now.toISOString().slice(0, 10))
  const { start, end } = query.range
    ? dates(query.range, now)
    : { start: new Date(today - (query.days - 1) * day), end: now }
  const span = Math.floor((end.getTime() - start.getTime()) / day) + 1
  const compare = query.kind === 'overview' && query.compare
    ? dates(query.compare, now)
    : { start: new Date(start.getTime() - span * day), end: new Date(end.getTime() - span * day) }
  return { start, end, compare, hourly: span === 1 }
}
