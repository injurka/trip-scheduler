import { expect, it } from 'bun:test'
import { groupPins, mapLayout, mapPoint, pinSize, world } from '../src/04.features/visitors/map-layout'

it('uses a public city center or falls back to one country marker', () => {
  const place = { countryCode: 'NP', city: 'Kathmandu', firstSeen: '', observedAt: '', center: null }
  const [x, y] = world.NP.center
  expect(mapPoint(place)).toEqual({ x, y, key: 'NP', city: false })
  expect(mapPoint({ ...place, city: null })).toEqual(mapPoint(place))
  expect(mapPoint({ ...place, center: { lat: 27.7, lng: 85.3 } })).toEqual({ x: 265.3, y: 62.3, key: 'NP:Kathmandu', city: true })
  expect(mapPoint({ ...place, countryCode: 'ZZ' })).toBeUndefined()
  expect(mapLayout([], undefined, 2, 0).box).toBe('0 0 360 180')
})

it('fits visits on both sides of the antimeridian in one Pacific view', () => {
  const points = [{ x: 358.4, y: 108.1, city: true }, { x: 8.2, y: 103.8, city: true }]
  const view = mapLayout(points, points[0], 2, 0)
  expect(view.repeat).toBeTrue()
  expect(view.width).toBeLessThan(20)
  for (const point of points)
    expect(view.position(point)).toBeDefined()
})

it('keeps every city reachable and pin targets apart at the edges of a phone map', () => {
  const width = 280
  const height = 210
  const points = [
    { u: 0, v: 0 },
    { u: 0.21, v: 0.05 },
    { u: 0.42, v: 0 },
    { u: 1, v: 1 },
    { u: 0.97, v: 1 },
    { u: 1, v: 0.8 },
  ]
  const groups = groupPins(points, width, height)
  expect(groups.map(group => group.pins.length)).toEqual([2, 1, 3])
  expect(groups.flatMap(group => group.pins)).toEqual(points)
  for (const [i, group] of groups.entries()) {
    expect(Math.min(group.x, width - group.x, group.y, height - group.y)).toBeGreaterThanOrEqual(pinSize / 2)
    for (const other of groups.slice(i + 1))
      expect(Math.max(Math.abs(group.x - other.x), Math.abs(group.y - other.y))).toBeGreaterThanOrEqual(pinSize)
  }
})

it('keeps all places visible on zoom out and follows the selected place on zoom in', () => {
  const north = { x: 229.1, y: 34.2, city: true }
  const south = { x: 283.85, y: 88.71, city: true }
  for (const ratio of [1.2, 2.2, 3]) {
    for (const zoom of [0, -1, -2]) {
      const view = mapLayout([north, south], north, ratio, zoom)
      expect(view.position(north)).toBeDefined()
      expect(view.position(south)).toBeDefined()
    }
    const zoomed = mapLayout([north, south], south, ratio, 3)
    expect(zoomed.position(north)).toBeUndefined()
    expect(zoomed.position(south)).toBeDefined()
  }
})
