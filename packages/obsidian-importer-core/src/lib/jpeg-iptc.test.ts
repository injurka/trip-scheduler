import { expect, test } from 'bun:test'
import { normalizeJpegKeywords } from './jpeg-iptc'

test('only pads IPTC keywords in the upload copy', () => {
  const field = [0x1C, 2, 25, 0, 3, 65, 0, 0]
  const segment = [...Buffer.from('Photoshop 3.0\0' + '8BIM'), 4, 4, 0, 0, 0, 0, 0, field.length, ...field]
  const jpeg = Uint8Array.from([255, 216, 255, 237, 0, segment.length + 2, ...segment, 255, 218, ...field])
  const result = normalizeJpegKeywords(jpeg)
  expect([...result.slice(-13)]).toEqual([65, 32, 32, 255, 218, ...field])
  expect(jpeg[6 + segment.length - 1]).toBe(0)
  expect(normalizeJpegKeywords(result)).toBe(result)
  const truncated = jpeg.slice(0, 6 + segment.length - 1)
  expect(normalizeJpegKeywords(truncated)).toBe(truncated)
})
