import { parseDayMetaFromMarkdown } from '@injurka/obsidian-importer-core/parsers/day-meta'
import { expect, test } from 'bun:test'

test('day metadata preserves Markdown and assigns semantic kinds including custom callouts', () => {
  const meta = parseDayMetaFromMarkdown(`# День 1
---
> [!IMPORTANT] Документы и маршрут
> - Паспорт

> [!PHOTOGRAPHY] Съёмка
> - Вечер

> [!SUMMARY] ⚡ Фокус дня
> - **Вылет:** 09:00

## 💰 Финансовые затраты на день
- **Итого:** 500 ₽`)
  expect(meta.map(m => m.kind)).toEqual(['documents', 'photography', 'focus', 'finance'])
  expect(meta[2].content).toBe('- **Вылет:** 09:00')
  expect(meta[3].subtitle).toBe('500 ₽')
})
