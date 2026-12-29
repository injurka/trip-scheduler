import type { AlertMetric, IncidentDelivery } from '@injurka/trip-contract/admin'
import { alertMinRequests, alertWindowMinutes, validAlertThreshold } from '@injurka/trip-contract/admin'
import { usd } from '~/01.shared/lib/format'

const windowText = `За ${alertWindowMinutes} мин при ${alertMinRequests} запросах и более.`
export const alertInfo = {
  errorPercent: { title: 'Ошибки API', unit: '%', hint: `Доля ответов со статусом 400 и выше. ${windowText}` },
  p95Ms: { title: 'Задержка API · p95', unit: 'мс', hint: `Время, за которое завершилось 95% запросов. ${windowText}` },
  dropped: { title: 'Потери телеметрии', unit: 'событий', hint: `События, которые сервер не смог принять в очередь или записать в БД за ${alertWindowMinutes} мин.` },
  connectionPercent: { title: 'Соединения PostgreSQL', unit: '%', hint: 'Клиентские соединения на сервере БД относительно max_connections.' },
  newErrorVisitors: { title: 'Новая массовая ошибка', unit: 'посетителей', hint: `Число посетителей с одной ошибкой за ${alertWindowMinutes} мин. Новая ошибка не встречалась предыдущие 24 часа.` },
  dailyUsd: { title: 'Суточный бюджет ИИ', unit: 'USD', hint: 'Оценка с 00:00 UTC по текущим тарифам моделей. Превышение не блокирует запросы.' },
} satisfies Record<AlertMetric, { title: string, unit: string, hint: string }>

export const deliveries: Record<IncidentDelivery, string> = {
  off: 'Отключён',
  pending: 'Нет подтверждения',
  sent: 'Отправлено',
  suppressed: 'Лимит частоты',
  failed: 'Сбой отправки',
}

const precise = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 6 })
const plural = new Intl.PluralRules('ru-RU')

export function alertValue(metric: AlertMetric, value: number | null) {
  if (value === null)
    return '—'
  if (metric === 'dailyUsd')
    return usd(value)
  const form = plural.select(value)
  let unit = alertInfo[metric].unit
  if (metric === 'dropped')
    unit = form === 'one' ? 'событие' : form === 'few' ? 'события' : 'событий'
  if (metric === 'newErrorVisitors')
    unit = form === 'one' ? 'посетитель' : form === 'few' ? 'посетителя' : 'посетителей'
  return `${precise.format(value)} ${unit}`
}

export function parseThreshold(metric: AlertMetric, input: string) {
  const normalized = input.trim().replace(',', '.')
  if (!/^\d+(?:\.\d{1,6})?$/.test(normalized))
    return null
  const value = Number(normalized)
  return validAlertThreshold(metric, value) ? value : null
}
