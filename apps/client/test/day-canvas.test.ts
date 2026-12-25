import { expect, test } from 'bun:test'
import { dayCanvasBlocks } from '../src/renderer/components/04.features/trip-info/trip-plan/lib/day-canvas'

const metro = [
  '```transport',
  'type: metro',
  'title: "MRT Bayfront → Bugis"',
  'showMap: true',
  'routes:',
  '  - from: "Bayfront (DT16)"',
  '    to: "Bugis (DT14)"',
  '    line: "Downtown Line"',
  '    code: "DT"',
  '    color: "#005EC4"',
  '    direction: "Bukit Panjang"',
  '    stops: 2',
  '```',
].join('\n')

test('keeps gallery groups separated by text and preserves inline images', () => {
  const source = '![a](trips/a)\n\n![b](trips/b)\n\nText ![c](trips/c)\n\n![d](trips/d)'

  expect(dayCanvasBlocks(source, [])).toMatchObject([
    { type: 'gallery', imageUrls: ['trips/a', 'trips/b'] },
    { type: 'markdown', text: expect.stringContaining('Text ![c]') },
    { type: 'gallery', imageUrls: ['trips/d'] },
  ])
})

test('renders metro rides and uses matching city data when available', () => {
  const [section] = dayCanvasBlocks(metro, [])

  if (section?.type !== 'metro')
    throw new Error('Expected metro section')

  expect(section.rides[0]).toMatchObject({ lineNumber: 'DT', direction: 'Bukit Panjang', stops: 2 })
  const city = { ...section, mode: 'city' as const, systemId: 'sg', rides: section.rides.map(ride => ({ ...ride, startStation: 'Bayfront', endStation: 'Bugis' })) }

  expect(dayCanvasBlocks(metro, [city])[0]).toMatchObject({ systemId: 'sg', showMap: true })
  expect(dayCanvasBlocks(metro.replace('Bugis (DT14)', 'Other'), [city])[0]).toMatchObject({ mode: 'free' })
  expect(dayCanvasBlocks('```transport\ntype: metro\n```', [])).toEqual([{ type: 'markdown', text: '```transport\ntype: metro\n```' }])
})
