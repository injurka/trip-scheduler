import type { Actor, EventRow, Source } from '@injurka/trip-contract/admin'

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })
export const num = (value: number) => number.format(value)
export const pct = (value: number, total: number) => total ? `${num(value / total * 100)}%` : '—'
export const ms = (value: number | null) => value === null ? '—' : value < 1000 ? `${num(value)} мс` : `${num(value / 1000)} с`
export function size(bytes: number | null) {
  if (bytes === null)
    return '—'
  const units = ['Б', 'КиБ', 'МиБ', 'ГиБ', 'ТиБ']
  let order = 0
  while (bytes >= 1024 && order < units.length - 1) {
    bytes /= 1024
    order++
  }
  return `${num(bytes)} ${units[order]}`
}

export function date(value: string) {
  const d = new Date(value).toISOString()
  return `${d.slice(8, 10)}.${d.slice(5, 7)} ${d.slice(11, 19)}`
}

const labels: Record<string, string> = {
  'root': 'Главная',
  'trip-info': 'Поездка',
  'trip-list': 'Список поездок',
  'sign-in': 'Вход',
  'sign-up': 'Регистрация',
  'auth-callback': 'Возврат после входа',
  'forgot-password': 'Восстановление пароля',
  'about': 'О проекте',
  'onboarding': 'Знакомство',
  'useful-links': 'Полезные ссылки',
  'terms': 'Условия',
  'privacy': 'Конфиденциальность',
  'oss-licenses': 'Лицензии',
  'not-found': 'Страница не найдена',
  'explore': 'Обзор направлений',
  'user-profile': 'Профиль',
  'user-settings': 'Настройки',
  'user-quota': 'Лимиты',
  'user-storage': 'Файлы',
  'post-list': 'Лента',
  'post-create': 'Новая публикация',
  'post-details': 'Публикация',
  'post-edit': 'Редактор публикаций',
  'blog-list': 'Блог',
  'blog-article': 'Статья',
  'blog-create': 'Новая статья',
  'blog-edit': 'Редактор статей',
  'activity': 'Активность',
  'activity-map': 'Карта активности',
  'activity-tracking': 'Трекинг',
  'overview': 'Обзор',
  'day': 'План дня',
  'map': 'Карта',
  'bookings': 'Бронирования',
  'finances': 'Финансы',
  'checklist': 'Чек-лист',
  'documents': 'Документы',
  'gallery': 'Галерея',
  'notes': 'Заметки',
  'static': 'Статическая страница',
  'other': 'Другое',
  'web': 'Браузер',
  'mobile-web': 'Мобильный веб',
  'pwa': 'PWA',
  'tauri': 'Приложение ПК',
  'android': 'Android',
  'ios': 'iOS',
  'app.ready': 'Запуск приложения',
  'page.load': 'Загрузка страницы',
  'page.ttfb': 'Первый байт (TTFB)',
  'page.lcp': 'Отрисовка (LCP)',
  'route.change': 'Переход',
  'page.view': 'Просмотр',
  'trip.section': 'Раздел поездки',
  'client.error': 'Ошибка клиента',
  'route': 'Маршрут',
  'memories': 'Воспоминания',
  'post': 'Публикации',
}
export const label = (key: string | null) => key ? labels[key] ?? key : '—'
export const sources: Record<Source, string> = { client: 'Клиент', trpc: 'tRPC', http: 'HTTP' }

export function actor(row: Pick<EventRow, 'guestId' | 'userId'>): Actor | undefined {
  if (row.userId)
    return { kind: 'user', id: row.userId }
  if (row.guestId)
    return { kind: 'guest', id: row.guestId }
}
