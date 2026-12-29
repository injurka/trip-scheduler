import type { AlertMetric, InfrastructureMetrics } from '@injurka/trip-contract/admin'
import { ms, num, size, usd } from '~/01.shared/lib/format'

const rps = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 })
const rate = (value: number) => `${size(value)}/с`

export const resources = {
  rps: { name: 'Запросы API в секунду', method: 'Среднее', format: (value: number) => rps.format(value) },
  p95Ms: { name: 'Задержка API · p95', method: 'Максимум', format: ms },
  p99Ms: { name: 'Задержка API · p99', method: 'Максимум', format: ms },
  cpuPercent: { name: 'CPU процесса', method: 'Среднее', format: (value: number) => `${num(value)}%` },
  rssBytes: { name: 'Память RSS', method: 'Максимум', format: size },
  lagMs: { name: 'Задержка цикла событий', method: 'Максимум', format: ms },
  connections: { name: 'Соединения PostgreSQL', method: 'Максимум', format: num },
  receivedBps: { name: 'Входящий трафик', method: 'Среднее', format: rate },
  sentBps: { name: 'Исходящий трафик', method: 'Среднее', format: rate },
  databaseBytes: { name: 'Размер БД', method: 'Максимум', format: size },
  storageBytes: { name: 'Файлы в квотах', method: 'Максимум', format: size },
  freeBytes: { name: 'Свободно на диске', method: 'Минимум', format: size },
  errorPercent: { name: 'Ошибки API', method: 'Максимум', format: (value: number) => `${num(value)}%` },
  connectionPercent: { name: 'Загрузка PostgreSQL', method: 'Максимум', format: (value: number) => `${num(value)}%` },
  dropped: { name: 'Потери телеметрии', method: 'Максимум', format: num },
  newErrorVisitors: { name: 'Новая массовая ошибка', method: 'Максимум', format: num },
  dailyUsd: { name: 'Расходы ИИ за сутки', method: 'Максимум', format: usd },
} satisfies Record<keyof InfrastructureMetrics | AlertMetric, { name: string, method: string, format: (value: number) => string }>

export function resourceValue(key: keyof typeof resources, value: number | null | undefined) {
  return value == null ? '—' : resources[key].format(value)
}

export function uptime(seconds: number) {
  if (seconds < 60)
    return `${seconds} с`
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor(seconds / 3600) % 24
  const minutes = Math.floor(seconds / 60) % 60
  return [days && `${days} дн.`, hours && `${hours} ч`, `${minutes} мин`].filter(Boolean).join(' ')
}
