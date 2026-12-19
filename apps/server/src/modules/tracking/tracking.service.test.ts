import { beforeEach, expect, it, mock } from 'bun:test'
import { PgDialect } from 'drizzle-orm/pg-core'
import { trackActivityCorrections, trackPoints } from '../../../db/schema'

let rawRows: unknown[] = []
let correctionRows: unknown[] = []
let queriedParams: unknown[] = []
let correctionInsert: unknown = null

let confirmed: { clientPointId: string }[] = []
let failWrite = false
let failCommit = false
const transaction = {
  execute: async () => {},
  insert: (table: unknown) => ({ values: (values: unknown) => {
    if (table === trackActivityCorrections)
      correctionInsert = values
    return { onConflictDoNothing: () => ({ returning: async () => {
      if (failWrite)
        throw new Error('write failed')
      return []
    } }) }
  } }),
  select: (selection?: Record<string, unknown>) => ({ from: (table: unknown) => ({ where: (filter: Parameters<PgDialect['sqlToQuery']>[0]) => {
    queriedParams = new PgDialect().sqlToQuery(filter).params
    const rows = selection?.time ? [{ time: null }] : table === trackPoints && selection?.id ? rawRows : table === trackActivityCorrections ? [] : confirmed
    return Object.assign(Promise.resolve(rows), { limit: async () => rows.slice(0, 1) })
  } }) }),
}
mock.module('../../../db', () => ({ db: {
  transaction: async (fn: (tx: typeof transaction) => Promise<unknown>) => {
    const result = await fn(transaction)
    if (failCommit)
      throw new Error('commit failed')
    return result
  },
  select: () => ({ from: (table: unknown) => ({ where: (filter: Parameters<PgDialect['sqlToQuery']>[0]) => {
    queriedParams = new PgDialect().sqlToQuery(filter).params
    return {
      orderBy: async () => table === trackActivityCorrections ? correctionRows : rawRows,
      limit: async () => rawRows.slice(0, 1),
    }
  } }) }),
  insert: () => ({ values: async (values: unknown) => { correctionInsert = values } }),
  delete: () => ({ where: (filter: Parameters<PgDialect['sqlToQuery']>[0]) => {
    queriedParams = new PgDialect().sqlToQuery(filter).params
    return { returning: async () => [] }
  } }),
} }))
mock.module('../../lib/db-monitoring', () => ({ measureDbQuery: async (_table: string, _op: string, fn: () => Promise<unknown>) => fn() }))
const { trackingService } = await import('./tracking.service')
const points = ['point-0001', 'point-0002'].map(clientPointId => ({
  clientPointId,
  sessionId: 'session',
  tsUtc: Date.now(),
  lat: 55,
  lng: 48,
  altitude: null,
  accuracy: 5,
  speed: 0,
  bearing: null,
  activity: 'still' as const,
  activityConfidence: 90,
}))
beforeEach(() => {
  rawRows = []
  correctionRows = []
  queriedParams = []
  correctionInsert = null
  confirmed = []
  failWrite = false
  failCommit = false
})
it('acknowledges persisted IDs again on a retry', async () => {
  confirmed = points.map(point => ({ clientPointId: point.clientPointId }))
  const first = await trackingService.ingestBatch('user', { points })
  const retry = await trackingService.ingestBatch('user', { points })
  expect(first.accepted).toEqual(['point-0001', 'point-0002'])
  expect(retry).toEqual(first)
})
it('drops points with accuracy worse than MAX_ACCURACY_M while acknowledging their IDs', async () => {
  confirmed = [{ clientPointId: 'point-0001' }]
  const batch = [
    points[0],
    { ...points[1], clientPointId: 'point-noisy-175', accuracy: 175 },
  ]
  const res = await trackingService.ingestBatch('user', { points: batch })
  expect(res).toMatchObject({ accepted: ['point-noisy-175', 'point-0001'], dropped: ['point-noisy-175'], insertedCount: 0, duplicateCount: 1, rejectedCount: 0 })
})
it('does not acknowledge IDs missing from user-owned rows', async () => {
  confirmed = [{ clientPointId: 'point-0001' }]
  expect(await trackingService.ingestBatch('user', { points })).toMatchObject({ accepted: ['point-0001'], rejectedCount: 1 })
})
it('fails the request on a database write or commit failure', async () => {
  failWrite = true
  await expect(trackingService.ingestBatch('user', { points })).rejects.toThrow('write failed')
  failWrite = false
  failCommit = true
  await expect(trackingService.ingestBatch('user', { points })).rejects.toThrow('commit failed')
})

it('rejects corrections without a point owned by the caller and scopes delete by user', async () => {
  await expect(trackingService.correctActivity('owner-a', { sessionId: 'session', startedAt: 1_800_000_000_000, endedAt: 1_800_000_060_000, activity: 'vehicle' })).rejects.toThrow('GPS')
  expect(queriedParams).toContain('owner-a')
  expect(queriedParams).toContain('session')
  expect(correctionInsert).toBeNull()
  expect(await trackingService.removeActivityCorrection('owner-a', 'correction-id')).toEqual({ success: false })
  expect(queriedParams).toContain('owner-a')
  expect(queriedParams).toContain('correction-id')
})

it('stores corrections separately and overlays effective labels when reading an old day', async () => {
  const time = Date.parse('2026-11-10T13:00:00Z')
  rawRows = Array.from({ length: 40 }, (_, i) => ({
    id: `id-${i}`,
    clientPointId: `point-${i}`,
    userId: 'owner',
    sessionId: 'session',
    tsUtc: new Date(time + i * 5_000),
    lat: 0,
    lng: 48 + i * 70 / 111_195,
    speed: 14,
    accuracy: 7,
    altitude: null,
    bearing: null,
    activity: 'walk',
    activityConfidence: 90,
    deviceActivity: 'walk',
    deviceActivityConfidence: 90,
  }))
  const input = { sessionId: 'session', startedAt: time + 20_000, endedAt: time + 80_000, activity: 'bike' as const }
  await trackingService.correctActivity('owner', input)
  expect(correctionInsert).toEqual(expect.objectContaining({ ...input, userId: 'owner', startedAt: new Date(input.startedAt), endedAt: new Date(input.endedAt) }))
  correctionRows = [{ ...correctionInsert as object, id: 'correction-id', createdAt: new Date(time) }]
  const day = await trackingService.getDay('owner', { dayUtc: '2026-11-10', timeZone: 'UTC' })
  expect(day.points[10].activity).toBe('bike')
  const { summary } = await trackingService.getDaySummary('owner', { dayUtc: '2026-11-10', timeZone: 'UTC' })
  expect(summary.byActivity.some(activity => activity.activity === 'bike')).toBe(true)
  expect(summary.totalDistanceM).toBeCloseTo(day.segments.reduce((distance, segment) => distance + segment.distanceM, 0))
  expect(day.points[10].activitySource).toBe('manual')
  expect(day.points[10].recordedActivity).toBe('walk')
  expect(day.points[20].activity).toBe('vehicle')
  expect(day.points[20].deviceActivity).toBe('walk')
  expect((rawRows[10] as { activity: string }).activity).toBe('walk')
  correctionRows = []
  expect((await trackingService.getDay('owner', { dayUtc: '2026-11-10', timeZone: 'UTC' })).points[10].activity).toBe('vehicle')
})

it('separates stationary time, gaps and movement in the day summary', async () => {
  const start = Date.parse('2026-11-10T13:00:00Z')
  const input = { dayUtc: '2026-11-10', timeZone: 'UTC' }
  rawRows = Array.from({ length: 401 }, (_, i) => ({
    ...points[0],
    clientPointId: String(i),
    tsUtc: new Date(start + i * 3000),
  }))
  const rest = await trackingService.getDaySummary('owner', input)
  expect(rest.summary).toMatchObject({ movingDurationMs: 0, totalDurationMs: 1200000, totalDistanceM: 0, gapDurationMs: 0 })
  rawRows = Array.from({ length: 101 }, (_, i) => ({
    ...points[0],
    clientPointId: String(i),
    tsUtc: new Date(start + i * 3000 + (i >= 50 ? 300000 : 0)),
    lat: 55 + i * 0.00004 + (i >= 50 ? 0.004 : 0),
    speed: 1.5,
    activity: 'walk',
  }))
  const walk = await trackingService.getDaySummary('owner', input)
  expect(walk.summary).toMatchObject({ movingDurationMs: 297000, totalDurationMs: 297000, gapDurationMs: 303000 })
})
