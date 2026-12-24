import type { MarkdownLibrary } from '@injurka/trip-contract/markdown'
import { DayMetaInfoSchema } from '@injurka/trip-contract/day-meta'
import { MarkdownLibrarySchema } from '@injurka/trip-contract/markdown'
import { describe, expect, it } from 'bun:test'

describe('Markdown library contract', () => {
  const style: MarkdownLibrary['styles'][number] = {
    id: 'focus',
    name: 'Фокус',
    accent: 'badge',
    layout: 'cards',
    gap: 8,
    padding: 8,
    radius: 8,
    tint: 9,
    stripe: true,
    labels: 'heading',
    pills: true,
    times: true,
    amounts: false,
    totals: false,
    headings: true,
    stripedTables: true,
  }
  const library: MarkdownLibrary = { version: 1, styles: [style], rules: [{ by: 'kind', match: 'focus', styleId: 'focus' }] }

  it('round-trips rules and day metadata', () => {
    const badge = { id: crypto.randomUUID(), title: 'Focus', kind: 'focus', styleId: 'focus' }
    expect(DayMetaInfoSchema.parse(badge)).toEqual(badge)
    expect(MarkdownLibrarySchema.parse(library)).toEqual(library)
  })

  it('rejects invalid values, duplicate IDs and missing rule targets', () => {
    for (const styles of [[], [style, style], [{ ...style, accent: 'url(example)' }], [{ ...style, gap: 1000 }], [{ ...style, css: 'body {}' }]])
      expect(MarkdownLibrarySchema.safeParse({ ...library, styles }).success).toBe(false)
  })
})
