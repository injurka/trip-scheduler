import { expect, it } from 'bun:test'
import { readRoadCache, writeRoadCache } from './road-cache.schemas'

const tripId = crypto.randomUUID()
const key = 'b'.repeat(64)
const route = { key, geometry: '_p~iF~ps|U_ulLnnqC_mqNvxq`@', distance: 19, duration: 8, savedAt: Date.now() }

it('accepts bounded polyline5 routes and rejects malformed or stationary paths', () => {
  const valid = (geometry: string) => writeRoadCache.safeParse({ tripId, routes: [{ ...route, geometry }] }).success
  expect(valid(route.geometry)).toBe(true)
  for (const bad of ['', '??', '????', '??AA_', '??A', '??!!', '~~~~~~~??', '~~~~~B???', '??AA'.repeat(17000)])
    expect(valid(bad)).toBe(false)
})

it('bounds cache requests and rejects invalid metrics and identifiers', () => {
  expect(readRoadCache.safeParse({ tripId, keys: [key] }).success).toBe(true)
  expect(readRoadCache.safeParse({ tripId, keys: Array.from({ length: 51 }).fill(key) }).success).toBe(false)
  expect(writeRoadCache.safeParse({ tripId, routes: Array.from({ length: 11 }).fill(route) }).success).toBe(false)
  for (const fields of [{ distance: -1 }, { duration: 0.5 }, { key: 'bad' }, { savedAt: 0 }])
    expect(writeRoadCache.safeParse({ tripId, routes: [{ ...route, ...fields }] }).success).toBe(false)
})
