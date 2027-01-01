import { confirmedMovementMs } from '@limiteddissolve/track-processing'

export function formatActivityDay(dayUtc: string, isToday: boolean): string {
  if (isToday)
    return 'Сегодня'

  return new Date(`${dayUtc}T12:00:00Z`).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' })
}

export function formatActivityDistance(meters: number): string {
  return meters < 1000 ? `${Math.round(meters)} м` : `${(meters / 1000).toFixed(1)} км`
}

export function formatActivityDuration(ms: number): string {
  if (ms > 0 && ms < 60_000)
    return '< 1 мин'

  const minutes = Math.round(ms / 60_000)

  if (minutes > 0 && minutes % 60 === 0)
    return `${minutes / 60} ч`

  return minutes < 60 ? `${minutes} мин` : `${Math.floor(minutes / 60)} ч ${minutes % 60} мин`
}

export function formatActivityTime(ts: number | null, timeZone?: string): string {
  return ts ? new Date(ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone }) : '--:--'
}

/** Older responses have only the per-activity breakdown. Unknown is reported separately. */
export function movingTime(day: import('./types').DaySummary): number {
  return day.movingDurationMs ?? day.byActivity.reduce((sum, item) => sum + confirmedMovementMs(item), 0)
}

const ru = new Intl.PluralRules('ru-RU')

export function formatReviewCount(count: number, includeAdjective = false) {
  const plural = ru.select(count)

  if (includeAdjective)
    return `${count} ${plural === 'one' ? 'спорный участок' : plural === 'few' ? 'спорных участка' : 'спорных участков'}`

  return `${count} ${plural === 'one' ? 'участок' : plural === 'few' ? 'участка' : 'участков'}`
}
