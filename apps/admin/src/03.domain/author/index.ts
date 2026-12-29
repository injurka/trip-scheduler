import type { ContentMetrics, ContentPost, ContentTrip } from '@injurka/trip-contract/admin'
import { num } from '~/01.shared/lib/format'

export const accountTabs = [
  { value: 'activity', label: 'Активность' },
  { value: 'profile', label: 'Кто заходил' },
  { value: 'trips', label: 'Поездки' },
  { value: 'posts', label: 'Посты' },
] as const
export const scopes = [
  { value: 'others', label: 'Без автора' },
  { value: 'owner', label: 'Только автор' },
  { value: 'all', label: 'Все' },
] as const
export type AccountTab = typeof accountTabs[number]['value']
export type Publication = ContentTrip | ContentPost

export function visitors(metrics: ContentMetrics) {
  return metrics.users + metrics.guests
}

export function publicationTitle(item: Publication) {
  if (item.title.trim())
    return item.title
  const fallback = item.kind === 'trip' ? 'Поездка' : 'Пост'
  return `${fallback} · ${item.id.slice(0, 8)}`
}

export function publicationStatus(item: Publication) {
  if (item.kind === 'post') {
    const state = { draft: 'Черновик', planned: 'Не опубликован', completed: 'Опубликован' }
    return state[item.status]
  }
  const state = { draft: 'Черновик', planned: 'Запланирована', completed: 'Завершена' }
  return `${item.visibility === 'public' ? 'Публичная' : 'Закрытая'} · ${state[item.status]}`
}

export function publicationFacts(item: Publication) {
  return item.kind === 'trip'
    ? [`Дней · ${num(item.days)}`, `Активностей · ${num(item.activities)}`, `Других участников · ${num(item.participants)}`]
    : [`Лайков · ${num(item.likes)}`, `Сохранений · ${num(item.saves)}`, `Комментариев · ${num(item.comments)}`]
}
