import type { RoadRecord } from '../src/renderer/shared/services/geo/road-geometry-cache'
import type { RouterInput } from '../src/renderer/shared/types/trpc'
import { expect, it, mock } from 'bun:test'
import { createRoadCache } from '../src/renderer/shared/services/geo/road-server-cache'

const tripId = crypto.randomUUID()
const record: RoadRecord = { geometry: [[101.69, 3.14], [101.71, 3.15]], distance: 900, duration: 600, savedAt: Date.now() }

it('shares geometry and metrics across devices while keeping profiles and providers separate', async () => {
  const rows: RouterInput['geo']['writeRoadCache']['routes'] = []
  const api = {
    write: mock(async (input: RouterInput['geo']['writeRoadCache']) => {
      expect(input.tripId).toBe(tripId)
      rows.push(...input.routes)
    }),
    read: mock(async ({ keys }: { keys: string[] }) => rows.filter(row => keys.includes(row.key))),
  }
  const first = createRoadCache(tripId, api)
  first.enqueue('foot', record)
  first.enqueue('expired', { ...record, savedAt: 1 })
  first.enqueue('uploaded', { ...record, syncedTripId: tripId })
  await first.flush()
  expect(rows).toHaveLength(1)
  expect(rows[0]?.key).toMatch(/^[a-f0-9]{64}$/)
  const second = createRoadCache(tripId, api)
  const hits = await second.read(['foot', 'private:foot', 'bike'], new AbortController().signal)
  expect(hits.size).toBe(1)
  expect(hits.get('foot')).toEqual({ ...record, syncedTripId: tripId })
  second.enqueue('foot', hits.get('foot')!)
  await second.flush()
  expect(api.write).toHaveBeenCalledTimes(1)
})

it('limits batches, tolerates failed writes and treats aborted reads as misses', async () => {
  const write = mock(async () => {
    throw new Error('offline')
  })
  const read = mock(async () => [])
  const cache = createRoadCache(tripId, { read, write })
  const keys = Array.from({ length: 51 }, (_, i) => String(i))

  for (const key of keys)
    cache.enqueue(key, record)

  await cache.flush()
  expect(write).toHaveBeenCalledTimes(6)
  expect((await cache.read(keys, AbortSignal.abort())).size).toBe(0)
  expect(read).not.toHaveBeenCalled()
  await cache.read(keys, new AbortController().signal)
  expect(read).toHaveBeenCalledTimes(2)
})
