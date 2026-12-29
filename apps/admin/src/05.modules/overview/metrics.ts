import type { Overview, OverviewInsights } from '@injurka/trip-contract/admin'
import { activeSince, calendarStart } from '@injurka/trip-contract/admin'
import { ms, num, pct } from '~/01.shared/lib/format'
import { comparison, duration } from './comparison'

export const primary = {
  visitors: 'Посетители',
  active: 'Онлайн · 5 мин',
  errors: 'Ошибки всего',
  readyP95: 'Запуск p95',
}
const secondary = {
  views: 'Просмотры',
  sessions: 'Сессии',
  sessionMs: 'Средняя сессия',
  returning: 'Заходили в разные дни',
  requests: 'Запросы API',
  apiP95: 'Ответ API p95',
  registrations: 'Регистрации',
  trips: 'Новые поездки',
}
const audience = {
  dau: 'DAU · день',
  wau: 'WAU · 7 дней',
  mau: 'MAU · 30 дней',
}
const blocks = {
  trend: 'Динамика',
  problems: 'Частые проблемы',
  heatmap: 'Тепловая карта',
  platforms: 'Платформы',
  screens: 'Экраны',
  sections: 'Разделы поездки',
}
export const groups = [
  { title: 'Главные показатели', items: primary },
  { title: 'Активная аудитория', items: audience },
  { title: 'За период', items: secondary },
  { title: 'Графики и списки', items: blocks },
]
export type Block = keyof typeof blocks
export type Primary = keyof typeof primary
type Secondary = keyof typeof secondary

interface Metric<K extends string> {
  key: K
  value: string
  sparkline?: (number | null)[]
  delta?: ReturnType<typeof comparison>
}
export interface Highlight extends Metric<Primary> {
  detail: string
}

export function audienceWindows(info: OverviewInsights) {
  const cutoff = Date.parse(info.telemetryCutoff)
  const windows = { dau: 1, wau: 7, mau: 30 } as const
  return (Object.keys(windows) as (keyof typeof windows)[]).map((key) => {
    const current = calendarStart(new Date(info.end), windows[key]).getTime() >= cutoff ? info[key] : null
    const previous = calendarStart(new Date(info.compareEnd), windows[key]).getTime() >= cutoff ? info.previous[key] : null
    return {
      key,
      title: audience[key],
      current,
      previous,
      delta: current !== null && previous !== null ? comparison(current, previous) : undefined,
    }
  })
}

export function overviewMetrics(report: Overview, hidden: string[], hourly: boolean, customRange: boolean) {
  const { totals: t, insights: info, trend } = report
  const cutoff = info ? Date.parse(info.telemetryCutoff) : -Infinity
  const unavailable = !!info && Date.parse(info.end) < cutoff && !trend.some(row => row.views || row.sessions || row.requests || row.errors || row.users || row.guests)
  const partial = !!info && Date.parse(info.start) < cutoff
  const partialComparison = !!info && Date.parse(info.compareStart) < cutoff
  const previous = !partial && !partialComparison ? info?.previous : undefined
  const visible = ({ key }: { key: string }) => !hidden.includes(key)
  const highlights: Highlight[] = [
    {
      key: 'visitors',
      value: num(t.guests + t.users),
      detail: `Аккаунты\u00A0${num(t.users)} · Гостевые\u00A0ID\u00A0${num(t.guests)}`,
      sparkline: trend.map(row => row.guests + row.users),
      delta: previous && comparison(t.guests + t.users, previous.visitors),
    },
    {
      key: 'active',
      value: info && activeSince(new Date(info.end)).getTime() < cutoff ? '—' : num(t.active),
      detail: customRange ? 'До конца выбранного периода' : 'Включая фоновые запросы',
    },
    {
      key: 'errors',
      value: num(t.errors),
      detail: t.requests
        ? `Запросы API с ошибкой · ${pct(t.apiErrors, t.requests)} (${num(t.apiErrors)} из ${num(t.requests)})`
        : 'Запросов к API не было',
      sparkline: trend.map(row => row.errors),
      delta: previous && comparison(t.errors, previous.errors, num, true),
    },
    {
      key: 'readyP95',
      value: ms(t.readyP95),
      detail: t.readySamples ? `Замеры · ${num(t.readySamples)}` : 'Пока нет замеров',
      sparkline: info?.trend.map(row => row.readyP95),
      delta: previous && comparison(t.readyP95, previous.readyP95, ms, true),
    },
  ]
  const details: Metric<Secondary>[] = [
    {
      key: 'views',
      value: num(t.views),
      sparkline: trend.map(row => row.views),
      delta: previous && comparison(t.views, previous.views),
    },
    { key: 'sessions', value: num(t.sessions), sparkline: trend.map(row => row.sessions) },
  ]
  if (info) {
    details.push({
      key: 'sessionMs',
      value: duration(info.sessionMs),
      sparkline: info.trend.map(row => row.sessionMs),
      delta: previous && comparison(info.sessionMs, previous.sessionMs, duration),
    })
  }
  if (!hourly)
    details.push({ key: 'returning', value: num(t.returning) })
  details.push(
    {
      key: 'requests',
      value: num(t.requests),
      sparkline: trend.map(row => row.requests),
      delta: previous && comparison(t.requests, previous.requests),
    },
    { key: 'apiP95', value: ms(t.apiP95) },
  )
  if (info) {
    for (const key of ['registrations', 'trips'] as const) {
      details.push({
        key,
        value: num(info[key]),
        sparkline: info.trend.map(row => row[key]),
        delta: comparison(info[key], info.previous[key]),
      })
    }
  }

  return {
    unavailable,
    highlights: unavailable ? [] : highlights.filter(visible),
    details: details.filter(item => !unavailable || item.key === 'trips' || item.key === 'registrations').filter(visible).map(item => ({ ...item, title: secondary[item.key] })),
    audience: info && !unavailable ? audienceWindows(info).filter(visible) : [],
    partial,
    partialComparison,
  }
}
