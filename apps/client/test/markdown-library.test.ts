import { hasGalleryBlocks, renderGalleryMarkdown } from '@injurka/obsidian-importer-core/parsers/gallery'
import { MarkdownLibrarySchema } from '@injurka/trip-contract/markdown'
import { describe, expect, it } from 'bun:test'
import { renderMarkdown } from '../src/renderer/components/01.kit/kit-markdown-viewer/ui/markdown-appearance'
import { defaultLibrary, resolveAppearance } from '../src/renderer/components/04.features/trip-info/trip-plan/lib/markdown-library'

describe('day metadata styles', () => {
  it('accepts all built-in styles and rules under the persistence contract', () => {
    const library = defaultLibrary()
    expect(MarkdownLibrarySchema.parse(library)).toEqual(library)
  })

  it('resolves old titles without mutating content', () => {
    const library = defaultLibrary()

    for (const [title, expected] of [
      ['Документы и оплата', 'documents'],
      ['Документы и маршрут', 'documents'],
      ['Оперативный фокус дня (HUD)', 'focus'],
      ['Финансовые затраты на день', 'finance'],
      ['Безопасность', 'safety'],
      ['Мой блок', undefined],
    ] as const) {
      expect(resolveAppearance(Object.freeze({ id: 'item', title }), library)?.id).toBe(expected)
    }
  })

  it('respects manual overrides, explicit opt-out, deleted styles and rule priority', () => {
    const library = defaultLibrary()
    const item = { id: 'a', title: 'Документы', kind: 'focus' }
    expect(resolveAppearance(item, library)?.id).toBe('focus')
    library.rules.unshift({ by: 'contains', match: ' ДОКУ ', styleId: 'finance' })
    expect(resolveAppearance(item, library)?.id).toBe('finance')
    library.rules.unshift({ by: 'title', match: 'документы', styleId: 'standard' })
    expect(resolveAppearance(item, library)).toBeUndefined()
    expect(resolveAppearance({ ...item, styleId: 'bullets' }, library)?.id).toBe('bullets')

    for (const styleId of ['standard', 'deleted'])
      expect(resolveAppearance({ ...item, styleId }, defaultLibrary())).toBeUndefined()
  })
})

describe('styled Markdown rendering', () => {
  const library = defaultLibrary()
  const focus = resolveAppearance({ id: '1', title: 'Фокус дня' }, library)
  const finance = resolveAppearance({ id: '2', title: 'Финансовые затраты' }, library)

  it('only separates leading labels on the outer list, retaining nested lists and tasks', () => {
    const html = renderMarkdown('- **09:00** · Выход\n  - **Важно:** документы\n- [ ] Проверить\n- Текст **в середине**', focus)
    expect(html.match(/md-pair/g)).toHaveLength(1)
    expect(html).toContain('<div>Выход</div>')
    expect(html).toContain('<strong>Важно:</strong> документы')
    expect(html).toContain('checkbox')
    expect(html).toContain('Текст <strong>в середине</strong>')
  })

  it('leaves time inside links and code alone and does not apply formatting to other viewers', () => {
    const source = '- **Время:** 17:50–18:00 [09:00](https://example.com) `10:45` [[Встреча 12:00]]'
    const html = renderMarkdown(source, focus)
    expect(html).toContain('>09:00</a>')
    expect(html).toContain('<code>10:45</code>')
    expect(html).toContain('[[Встреча 12:00]]')
    expect(html.match(/md-time/g)).toHaveLength(1)
    expect(renderMarkdown(source)).not.toContain('md-pair')
  })

  it('keeps the explicit total, zero amounts and linked explanations without recalculation', () => {
    const html = renderMarkdown('- Транспорт: `1 200 ₽` — [поезд](https://example.com)\n- Билеты: 0 ₽.\n- **Итого за день:** 2 000 ₽\n- Отель оплачен отдельно.', finance)
    expect(html.match(/md-amount/g)).toHaveLength(3)
    expect(html).toContain('>0 ₽</span>')
    expect(html).toContain('>2 000 ₽</span>')
    expect(html).toContain('md-total')
    expect(html).toContain('>поезд</a>')
    expect(html).toContain('Отель оплачен отдельно.')
  })

  it('leaves the amount punctuation out of the finance detail', () => {
    const html = renderMarkdown('- **Итого за день:** `1 310 ₽`. [[Финансы]]\n- Билеты: 403 ₽. [Музей](https://example.com)', finance)
    expect(html).toContain('>1 310 ₽</span>')
    expect(html).toContain('<div class="md-detail">[[Финансы]]</div>')
    expect(html).toContain('<div class="md-detail"><a href="https://example.com">Музей</a></div>')
  })

  it('retains the total in a Markdown table and honors disabling emphasis', () => {
    const source = '| Категория | Сумма |\n| --- | ---: |\n| **Итого** | 100 ₽ |'
    expect(renderMarkdown(source, finance)).toContain('<td class="md-total">')
    expect(renderMarkdown(source, { ...finance!, totals: false })).not.toContain('md-total')
  })

  it('does not split amounts embedded in explanations or ranges inside code', () => {
    const html = renderMarkdown('- Если ехать на такси, доплата 500 ₽\n- Поезд: `200–500 ₽`\n- [[Отель]]', finance)
    expect(html).not.toContain('md-amount')
    expect(html).toContain('200–500 ₽')
    expect(html).toContain('[[Отель]]')
  })
})

describe('imported day canvas', () => {
  it('renders multiline Obsidian galleries in source order when media becomes available', () => {
    const source = 'Before\n\n```gallery\ntitle: "Changi"\nimages: [\n"02.png",\n"01.png"\n]\n```\n\nAfter'
    expect(hasGalleryBlocks(source)).toBe(true)
    expect(renderGalleryMarkdown(source, () => undefined)).toBe(source)
    const html = renderMarkdown(renderGalleryMarkdown(source, name => `trips/day/route/${name}`))
    expect(html.match(/<img /g)).toHaveLength(2)
    expect(html.indexOf('02.png')).toBeLessThan(html.indexOf('01.png'))
    expect(html).toContain('<strong>Changi</strong>')
    expect(html).not.toContain('<pre>')
  })
})
