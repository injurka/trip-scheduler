import { matchMetroGap } from '@limiteddissolve/track-processing/src/metro-catalog'
import { afterAll, beforeAll, describe, expect, it, spyOn } from 'bun:test'

describe.skipIf(!process.env.CORRECTION_BATCH_TEST_DATABASE_URL)('estimated metro routes', () => {
  beforeAll(() => {
    process.env.DATABASE_URL = process.env.CORRECTION_BATCH_TEST_DATABASE_URL!
  })
  afterAll(async () => {
    const { pool } = await import('../../../db')
    await pool.end()
  })

  it('validates keys and owners, supports undo, and keeps estimates out of measured statistics', async () => {
    const { db } = await import('../../../db')
    const { plans, users, trackPoints, trips } = await import('../../../db/schema')
    const { eq } = await import('drizzle-orm')
    const { CorrectionBatchSchema, saveCorrectionBatch } = await import('./correction-batch')
    const { trackingService } = await import('./tracking.service')
    const [plan] = await db.insert(plans).values({ name: crypto.randomUUID() }).returning()
    const [owner] = await db.insert(users).values({ planId: plan.id }).returning()
    const { id: userId } = owner
    const startedAt = Date.parse('2026-11-11T23:56:00Z')
    const endedAt = startedAt + 480_000
    const sessionId = crypto.randomUUID()
    const day = { dayUtc: '2026-11-12', timeZone: 'Asia/Taipei' }
    const a = { userId, sessionId, tsUtc: startedAt, lat: 25.032943, lng: 121.543551, accuracy: 7, activity: 'unknown' as const }
    const b = { ...a, tsUtc: endedAt, lat: 25.046255, lng: 121.517532 }
    const [path] = matchMetroGap(a, b)
    const route = { id: crypto.randomUUID(), sessionId, startedAt, endedAt, activity: 'metro' as const, metroRouteKey: path.key }
    const batch = CorrectionBatchSchema.parse({ ...day, additions: [{ ...route, metroRoute: { distanceM: 0 } }], removals: [] })
    const now = spyOn(Date, 'now').mockReturnValue(endedAt + 60_000)
    const history = async () => (await trackingService.getSummaries(userId, 2, day.timeZone)).find(s => s.dayUtc === day.dayUtc)
    try {
      await db.insert(trackPoints).values([a, b].map(p => ({ ...p, tsUtc: new Date(p.tsUtc), clientPointId: crypto.randomUUID() })))
      const original = await trackingService.getDay(userId, day)
      expect((await history())?.review).toMatchObject({ count: 1, metroTrips: 1, metroDurationMs: 480_000 })
      await expect(saveCorrectionBatch(crypto.randomUUID(), batch)).rejects.toThrow()
      await expect(saveCorrectionBatch(userId, { ...batch, additions: [{ ...route, metroRouteKey: 'arbitrary' }] })).rejects.toThrow()
      await expect(saveCorrectionBatch(userId, { ...batch, additions: [{ ...route, endedAt: endedAt + 1 }] })).rejects.toThrow()
      const manual = { id: crypto.randomUUID(), sessionId, startedAt, endedAt, activity: 'bus' as const }
      await expect(saveCorrectionBatch(userId, { ...batch, additions: [route, manual] })).rejects.toThrow()
      await saveCorrectionBatch(userId, batch)
      await saveCorrectionBatch(userId, batch)
      const updated = await trackingService.getDay(userId, day)
      expect(updated.points).toEqual(original.points)
      expect(updated.segments).toEqual(original.segments)
      expect(updated.corrections).toHaveLength(1)
      expect(updated.corrections[0].metroRoute).toEqual(path)
      const summary = async () => (await trackingService.getDaySummary(userId, day)).summary
      expect(await summary()).toMatchObject({ totalDistanceM: 0, gapDurationMs: 480_000, estimatedMetroDistanceM: path.distanceM, estimatedMetroDurationMs: 480_000 })
      expect(await history()).toEqual(await summary())
      expect((await summary()).review).toMatchObject({ count: 0, metroTrips: 0 })
      expect((await history())?.estimatedMetroDistanceM).toBe(path.distanceM)
      // 07:56–08:04 in Taipei is one trip morning, despite crossing midnight UTC.
      const { tripStatisticsService } = await import('../trip/trip-statistics.service')
      const [trip] = await db.insert(trips).values({ id: crypto.randomUUID(), userId, title: 'Metro', startDate: day.dayUtc, endDate: day.dayUtc }).returning()
      const stats = await tripStatisticsService.refresh(trip.id)
      expect(stats).toMatchObject({ trackedDays: 1, estimatedMetroDistanceM: path.distanceM, estimatedMetroDurationMs: 480_000 })
      expect((await tripStatisticsService.get(trip.id))?.estimatedMetroDistanceM).toBe(path.distanceM)
      await saveCorrectionBatch(userId, { ...batch, additions: [], removals: [route.id] })
      expect(await summary()).toMatchObject({ estimatedMetroDistanceM: 0, gapDurationMs: 480_000 })
      expect((await history())?.estimatedMetroDistanceM).toBe(0)
      await saveCorrectionBatch(userId, batch)
      expect((await history())?.estimatedMetroDistanceM).toBe(path.distanceM)
      const mid = { ...a, lat: 25.032729, lng: 121.51827, tsUtc: startedAt + 300_000 }
      await db.insert(trackPoints).values({ ...mid, tsUtc: new Date(mid.tsUtc), clientPointId: crypto.randomUUID() })
      expect((await summary()).estimatedMetroDistanceM).toBe(0)
      expect((await history())?.estimatedMetroDistanceM).toBe(0)
      await expect(saveCorrectionBatch(userId, { ...batch, additions: [{ ...route, id: crypto.randomUUID() }], removals: [route.id] })).rejects.toThrow()

      // The old, now superseded snapshot must not block either newly observed leg.
      const split = [[a, mid], [mid, b]].map(([start, finish]) => ({
        ...route,
        id: crypto.randomUUID(),
        startedAt: start.tsUtc,
        endedAt: finish.tsUtc,
        metroRouteKey: matchMetroGap(start, finish)[0].key,
      }))
      expect((await history())?.review).toMatchObject({ count: 1, metroTrips: 1, metroDurationMs: 480_000 })
      // An invalid leg rejects the whole transaction, including valid preceding legs.
      await expect(saveCorrectionBatch(userId, { ...batch, additions: [split[0], { ...split[1], metroRouteKey: 'stale' }] })).rejects.toThrow()
      expect((await summary()).estimatedMetroDistanceM).toBe(0)
      await saveCorrectionBatch(userId, { ...batch, additions: split })
      expect((await history())?.review).toMatchObject({ count: 0, metroTrips: 0 })
      expect(await summary()).toMatchObject({ totalDistanceM: 0, estimatedMetroDurationMs: 480_000 })
      expect(Math.abs((await summary()).estimatedMetroDistanceM - path.distanceM)).toBeLessThan(2)
      await expect(saveCorrectionBatch(userId, { ...batch, additions: [{ ...split[0], id: crypto.randomUUID() }] })).rejects.toThrow()
      await saveCorrectionBatch(userId, { ...batch, additions: [], removals: [split[0].id] })
      expect((await summary()).estimatedMetroDurationMs).toBe(180_000)
      expect((await history())?.review).toMatchObject({ count: 1, metroTrips: 1, metroDurationMs: 300_000 })
      await saveCorrectionBatch(userId, { ...batch, additions: [split[0]] })
      const delayed = { ...a, tsUtc: new Date(startedAt + 150_000), clientPointId: crypto.randomUUID(), lng: a.lng - 0.01 }
      await db.insert(trackPoints).values(delayed)
      expect((await summary()).estimatedMetroDurationMs).toBe(180_000)
      expect(await history()).toEqual(await summary())
      await saveCorrectionBatch(userId, { ...batch, additions: [], removals: split.map(s => s.id) })
      expect((await history())?.estimatedMetroDistanceM).toBe(0)
    }
    finally {
      now.mockRestore()
      await db.delete(users).where(eq(users.id, owner.id))
      await db.delete(plans).where(eq(plans.id, plan.id))
    }
  })

  it('requires support for the weak City Hall fix and preserves the stop and walk through save and undo', async () => {
    const { db } = await import('../../../db')
    const { plans, users, trackPoints } = await import('../../../db/schema')
    const { eq } = await import('drizzle-orm')
    const { saveCorrectionBatch } = await import('./correction-batch')
    const { trackingService } = await import('./tracking.service')
    const [plan] = await db.insert(plans).values({ name: crypto.randomUUID() }).returning()
    const [owner] = await db.insert(users).values({ planId: plan.id }).returning()
    const { id: userId } = owner
    const sessionId = crypto.randomUUID()
    const day = { dayUtc: '2026-11-12', timeZone: 'Asia/Singapore' }
    const arrival = Date.parse('2026-11-12T16:01:31.587+08:00')
    const departure = arrival - 89_297
    const cityHall = { userId, sessionId, tsUtc: departure - 72_183, lat: 1.292933, lng: 103.852609, accuracy: 52.4, activity: 'unknown' as const }
    const raffles = { ...cityHall, tsUtc: cityHall.tsUtc - 73_557, lat: 1.284067, lng: 103.851459, accuracy: 7 }
    const support = { ...cityHall, tsUtc: cityHall.tsUtc + 6666, accuracy: 26.174 }
    const onward = { ...cityHall, tsUtc: departure, accuracy: 5 }
    const bugis = { ...cityHall, tsUtc: arrival, lat: 1.300627, lng: 103.855839, accuracy: 23.7 }
    const insertFixes = (fixes: typeof cityHall[]) => db.insert(trackPoints).values(fixes.map(p => ({
      ...p,
      tsUtc: new Date(p.tsUtc),
      clientPointId: crypto.randomUUID(),
    })))
    const getDay = () => trackingService.getDay(userId, day)
    const summary = async () => (await trackingService.getDaySummary(userId, day)).summary
    try {
      // Raffles Place and City Hall share EW and NS. Ask for EW explicitly.
      const first = matchMetroGap(raffles, { ...cityHall, accuracy: support.accuracy }).find(r => r.lines[0] === 'EW')!
      const second = matchMetroGap(onward, bugis).find(r => r.lines[0] === 'EW')!
      const legs = [
        { id: crypto.randomUUID(), sessionId, startedAt: raffles.tsUtc, endedAt: cityHall.tsUtc, activity: 'metro' as const, metroRouteKey: first.key },
        { id: crypto.randomUUID(), sessionId, startedAt: departure, endedAt: arrival, activity: 'metro' as const, metroRouteKey: second.key },
      ]
      const batch = { ...day, additions: legs, removals: [] }
      await insertFixes([raffles, cityHall])
      await expect(saveCorrectionBatch(userId, { ...batch, additions: [legs[0]] })).rejects.toThrow()

      const platform = [support]
      for (let tsUtc = support.tsUtc + 3000; tsUtc < departure; tsUtc += 3000)
        platform.push({ ...onward, tsUtc })
      await insertFixes([...platform, onward, bugis])
      const still = { id: crypto.randomUUID(), sessionId, activity: 'still' as const, startedAt: cityHall.tsUtc, endedAt: support.tsUtc }
      const walkStart = arrival - 587
      const walk = { id: crypto.randomUUID(), sessionId, activity: 'walk' as const, startedAt: walkStart, endedAt: walkStart + 59_000 }
      await saveCorrectionBatch(userId, { ...batch, additions: [still, walk] })
      const original = await getDay()
      const before = await summary()
      expect(before.review).toMatchObject({ metroTrips: 1, metroDurationMs: 73_557 + 89_297, pauses: 0 })
      expect(original.points[1]).toMatchObject({ tsUtc: cityHall.tsUtc, activity: 'still', activitySource: 'manual' })
      expect(original.points.at(-1)).toMatchObject({ tsUtc: arrival, activity: 'walk', activitySource: 'manual' })

      // A precise edit inside the gap must still reject the entire batch.
      const overlap = { ...walk, id: crypto.randomUUID(), startedAt: walkStart + 1 }
      await expect(saveCorrectionBatch(userId, { ...batch, additions: [...legs, overlap] })).rejects.toThrow()
      expect((await getDay()).corrections).toEqual(original.corrections)

      await saveCorrectionBatch(userId, batch)
      const saved = await getDay()
      expect(saved.points).toEqual(original.points)
      expect(saved.segments).toEqual(original.segments)
      expect(saved.corrections.filter(c => !c.metroRoute)).toEqual(original.corrections)
      expect(saved.corrections.filter(c => c.metroRoute).map(c => [c.startedAt, c.endedAt, c.metroRoute?.key]))
        .toEqual(legs.map(c => [c.startedAt, c.endedAt, c.metroRouteKey]))
      expect(await summary()).toMatchObject({
        totalDistanceM: before.totalDistanceM,
        gapDurationMs: 73_557 + 89_297,
        estimatedMetroDurationMs: 73_557 + 89_297,
        estimatedMetroDistanceM: first.distanceM + second.distanceM,
        review: { metroTrips: 0, pauses: 0 },
      })

      await saveCorrectionBatch(userId, { ...day, additions: [], removals: legs.map(c => c.id) })
      expect(await getDay()).toEqual(original)
      expect(await summary()).toEqual(before)
    }
    finally {
      await db.delete(users).where(eq(users.id, userId))
      await db.delete(plans).where(eq(plans.id, plan.id))
    }
  })
})
