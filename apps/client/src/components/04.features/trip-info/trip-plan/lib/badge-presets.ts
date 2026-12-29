import type { DayMetaInfo } from '~/shared/types/models/activity'

export type DayMetaBadgePreset = Partial<Omit<DayMetaInfo, 'id'>> & {
  templateName: string
  templateDescription?: string
  templateCategory?: string
}

export const badgePresets: DayMetaBadgePreset[] = [
  {
    templateName: 'Список',
    templateCategory: 'Блоки дня',
    templateDescription: 'Маркированные пункты с пояснениями.',
    kind: 'bullets',
    icon: 'mdi:format-list-bulleted',
    color: '#A0C4FF',
    content: '- **Первый пункт** — пояснение.\n- **Второй пункт** — пояснение.',
  },
  {
    templateName: 'Фокус дня',
    templateCategory: 'Блоки дня',
    title: 'Фокус дня',
    kind: 'focus',
    icon: 'mdi:lightning-bolt',
    color: '#FF9F1C',
    content: '- **Утро:** выезд в 09:00.\n- **Вечер:** встреча в 18:30.',
  },
  {
    templateName: 'Документы и маршрут',
    templateCategory: 'Блоки дня',
    title: 'Документы и маршрут',
    kind: 'documents',
    icon: 'mdi:file-document-outline',
    color: '#FFADAD',
    content: '- **Документы:** паспорт и билеты.\n- **Маршрут:** сохранить карту офлайн.',
  },
  {
    templateName: 'Безопасность',
    templateCategory: 'Блоки дня',
    title: 'Безопасность',
    kind: 'safety',
    icon: 'mdi:alert-outline',
    color: '#FFD6A5',
    content: '- **На маршруте:** …\n- **Запасной план:** …',
  },
  {
    templateName: 'Маршрутный темп',
    templateDescription: 'Обозначить общий темп передвижения в течение дня.',
    templateCategory: 'Общее',
    title: 'Маршрутный темп:',
    subtitle: '<низкий/средний/высокий>',
    icon: 'mdi:walk',
    color: '#BDB2FF',
    content: `
**Низкий:** Расслабленные прогулки, много времени на остановки и фотографии.

<br />

**Средний:** Стандартный туристический темп, баланс между передвижением и осмотром.

<br />

**Высокий:** Быстрое передвижение, фокус на достижении ключевых точек.`,
  },
  {
    templateName: 'Финансовые затраты',
    templateCategory: 'Блоки дня',
    title: 'Финансовые затраты на день',
    kind: 'finance',
    subtitle: '~... ₽',
    icon: 'mdi:currency-usd',
    color: '#A3D9A5',
    content: '- Транспорт: `… ₽`\n- Питание: `… ₽`\n- Билеты: `… ₽`\n- **Итого за день:** `… ₽`',
  },
]
