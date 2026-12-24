import type { MarkdownLibrary, MarkdownStyle } from '@injurka/trip-contract/markdown'
import type { DayMetaInfo } from '~/shared/types/models/activity'
import { inferMetaKind } from '@injurka/trip-contract/meta-kind'

export const kindNames = [
  ['focus', 'Фокус дня'],
  ['finance', 'Финансовые затраты'],
  ['documents', 'Документы и маршрут'],
  ['safety', 'Безопасность'],
  ['bullets', 'Список'],
] as const

export function newAppearance(id: string, name: string): MarkdownStyle {
  return {
    id,
    name,
    layout: 'cards',
    accent: 'badge',
    gap: 8,
    padding: 12,
    radius: 10,
    tint: 9,
    stripe: false,
    labels: 'accent',
    pills: true,
    times: false,
    amounts: false,
    totals: false,
    headings: true,
    stripedTables: true,
  }
}

export function defaultLibrary(): MarkdownLibrary {
  return {
    version: 1,
    styles: [
      {
        ...newAppearance('focus', 'Оперативный фокус'),
        layout: 'outline',
        padding: 11,
        gap: 0,
        tint: 0,
        radius: 0,
        times: true,
      },
      {
        ...newAppearance('finance', 'Финансовая сводка'),
        layout: 'ledger',
        radius: 0,
        padding: 9,
        tint: 0,
        gap: 0,
        amounts: true,
        totals: true,
      },
      {
        ...newAppearance('documents', 'Подготовка'),
        layout: 'numbered',
        padding: 6,
        tint: 0,
        gap: 4,
      },
      { ...newAppearance('safety', 'Предупреждение'), stripe: true, accent: '#f07a45' },
      { ...newAppearance('bullets', 'Компактный список'), layout: 'bullets', padding: 6, gap: 4 },
    ],
    rules: kindNames.map(([kind]) => ({ by: 'kind', match: kind, styleId: kind })),
  }
}

export function resolveAppearance(item: DayMetaInfo, library: MarkdownLibrary) {
  const title = item.title.trim().toLowerCase()
  const kind = (item.kind || inferMetaKind(title) || '').toLowerCase()
  const id = item.styleId || library.rules.find((rule) => {
    const match = rule.match.trim().toLowerCase()

    if (!match)
      return false

    if (rule.by === 'kind')
      return kind === match

    return rule.by === 'title' ? title === match : title.includes(match)
  })?.styleId

  return library.styles.find(style => style.id === id)
}
