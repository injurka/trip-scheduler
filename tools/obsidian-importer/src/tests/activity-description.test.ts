import { expect, it } from 'bun:test'
import { enrichActivityWithMediaAndLocation } from '../lib/enricher'
import { parseActivitiesFromMarkdown } from '../parsers/activity'

it.each([
  ['* Сохранить билеты.', 'Сохранить билеты.'],
  ['- Документы\n    * Паспорт\n    * Билеты', 'Документы\n* Паспорт\n* Билеты'],
  ['* Паспорт\n* Билеты', 'Паспорт\n\nБилеты'],
  ['+ Паспорт\n\n+ Билеты', 'Паспорт\n\nБилеты'],
  ['- [ ] Паспорт\n- [x] Билеты', '- [ ] Паспорт\n- [x] Билеты'],
  ['- [ ] Скачать билет', '- [ ] Скачать билет'],
  ['**Важно**', '**Важно**'],
])('normalizes activity description %s', async (input, expected) => {
  const [activity] = parseActivitiesFromMarkdown(`* **10:00 - 10:40** — Документы:\n    ${input.replaceAll('\n', '\n    ')}`)
  const result = await enrichActivityWithMediaAndLocation(activity, new Map(), null, null, new Map(), new Map(), { geocode: false })
  const description = result.sections?.find(section => section.type === 'description')
  expect(description?.text).toBe(expected)
})
