import { expect, it } from 'bun:test'
import { stripMetadataNulls } from './image-metadata-json'

it('removes NUL padding from IPTC and EXIF while preserving dates and literal escapes', () => {
  const date = new Date()
  const result = stripMetadataNulls({
    iptc: { keywords: ['Portraits\0\0', 'Сингапур', '\\u0000'] },
    software: { creator: 'A\0B', modifyDate: date },
    rating: 0,
  })
  expect(result.iptc.keywords).toEqual(['Portraits', 'Сингапур', '\\u0000'])
  expect(result.software.creator).toBe('AB')
  expect(result.software.modifyDate).toBe(date)
  expect(result.rating).toBe(0)
})
