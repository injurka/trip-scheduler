import type { ReportQuery } from '@injurka/trip-contract/admin'
import people from '@iconify-icons/mdi/account-group-outline'
import alarm from '@iconify-icons/mdi/alert-circle-outline'
import bell from '@iconify-icons/mdi/bell-outline'
import adoption from '@iconify-icons/mdi/chart-box-outline'
import speed from '@iconify-icons/mdi/chart-timeline-variant'
import time from '@iconify-icons/mdi/clock-outline'
import settings from '@iconify-icons/mdi/cog-outline'
import funnel from '@iconify-icons/mdi/filter-variant'
import flag from '@iconify-icons/mdi/flag-outline'
import trip from '@iconify-icons/mdi/map-marker-path'
import pulse from '@iconify-icons/mdi/pulse'
import back from '@iconify-icons/mdi/replay'
import robot from '@iconify-icons/mdi/robot-outline'
import server from '@iconify-icons/mdi/server-outline'
import sync from '@iconify-icons/mdi/sync'
import release from '@iconify-icons/mdi/tag-outline'
import history from '@iconify-icons/mdi/timeline-clock-outline'
import dashboard from '@iconify-icons/mdi/view-dashboard-outline'

export type Page = ReportQuery['kind']
export const pages = {
  overview: { title: 'Обзор', icon: dashboard },
  visitors: { title: 'Посетители', icon: people },
  sessions: { title: 'Сессии', icon: time },
  retention: { title: 'Удержание', icon: back },
  adoption: { title: 'Использование', icon: adoption },
  funnels: { title: 'Воронки', icon: funnel },
  trips: { title: 'Поездки', icon: trip },
  ai: { title: 'Искусственный интеллект', icon: robot },
  performance: { title: 'Производительность', icon: speed },
  issues: { title: 'Ошибки', icon: alarm },
  sync: { title: 'Синхронизация', icon: sync },
  events: { title: 'Журнал событий', icon: history },
  releases: { title: 'Релизы', icon: release },
  system: { title: 'Система', icon: server },
  infrastructure: { title: 'Инфраструктура', icon: pulse },
  alerts: { title: 'Уведомления', icon: bell },
  incidents: { title: 'Инциденты', icon: flag },
  settings: { title: 'Настройки', icon: settings },
} as const satisfies Record<Page, { title: string, icon: { body: string } }>
export const headings: Partial<Record<Page, string>> = {
  visitors: 'Аудитория',
  adoption: 'Продукт',
  performance: 'Мониторинг',
  system: 'Ресурсы',
  alerts: 'Управление',
}
