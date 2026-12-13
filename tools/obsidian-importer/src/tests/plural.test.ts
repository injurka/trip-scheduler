import { expect, it } from 'bun:test'
import { plural } from '../lib/plural'

it('selects Russian plural forms for counted nouns', () => {
  expect(plural(1, 'статья', 'статьи', 'статей')).toBe('статья')
  expect(plural(2, 'статья', 'статьи', 'статей')).toBe('статьи')
  expect(plural(5, 'статья', 'статьи', 'статей')).toBe('статей')
  expect(plural(11, 'статья', 'статьи', 'статей')).toBe('статей')
  expect(plural(21, 'статья', 'статьи', 'статей')).toBe('статья')
  expect(plural(32, 'статья', 'статьи', 'статей')).toBe('статьи')
})
