import type { Actor, EventRow, Source } from '@injurka/trip-contract/admin'

export { actions } from './actions'
export type { EventFilter, EventQuery, VisitorFilter, VisitorQuery } from './queries'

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
  'page.fcp': 'Первый контент (FCP)',
  'page.inp': 'Отклик (INP)',
  'page.cls': 'Смещение макета (CLS)',
  'network.error': 'Ошибка сети',
  'offline.start': 'Переход в офлайн',
  'offline.end': 'Возврат в сеть',
  'offline.error': 'Ошибка офлайн-копии',
  'sync.queue': 'Очередь GPS',
  'sync.retry': 'Повтор отправки GPS',
  'sync.conflict': 'Конфликт синхронизации',
  'sync.error': 'Ошибка синхронизации',
  'sync.recovered': 'Синхронизация восстановлена',
  'sync.success': 'GPS-точки отправлены',
  'route.change': 'Переход',
  'page.view': 'Просмотр',
  'trip.section': 'Раздел поездки',
  'content.view': 'Открытие материала или профиля',
  'content.section': 'Открытие раздела маршрута',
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

export const clientOperations = Object.fromEntries(Object.entries(labels).filter(([id]) => id.includes('.')))
