import { matchMetroGap } from '@limiteddissolve/track-processing/src/metro-catalog'
import { expect, it } from 'bun:test'
import { eq } from 'drizzle-orm'
import { Context } from 'hono'

it.skipIf(!process.env.CORRECTION_BATCH_TEST_DATABASE_URL)('keeps automatic review and excluded GPS fixes private on public trip days', async () => {
  process.env.DATABASE_URL = process.env.CORRECTION_BATCH_TEST_DATABASE_URL!
  const { db, pool } = await import('../../../db')
  const { plans, users, trackPoints, trips } = await import('../../../db/schema')
  const { trackingRouter } = await import('./tracking.router')
  const [plan] = await db.insert(plans).values({ name: crypto.randomUUID() }).returning()
  const [owner] = await db.insert(users).values({ planId: plan.id }).returning()
  const { id: userId } = owner
  const day = { dayUtc: '2026-11-12', timeZone: 'Asia/Taipei' }
  const sessionId = crypto.randomUUID()
  const startedAt = Date.parse('2026-11-11T23:56:00Z')
  const endedAt = startedAt + 480_000
  const a = { userId, sessionId, tsUtc: startedAt, lat: 25.032943, lng: 121.543551, accuracy: 7, activity: 'unknown' as const }
  const b = { ...a, tsUtc: endedAt, lat: 25.046255, lng: 121.517532 }
  const noise = { ...b, tsUtc: endedAt + 5000, accuracy: 58, lng: b.lng + 0.005 }
  const discarded = { ...noise, tsUtc: noise.tsUtc + 5000, accuracy: 80 }
  const c = new Context(new Request('http://localhost/tracking'))
  const member = trackingRouter.createCaller({ db, c, user: { ...owner, plan } })
  const guest = trackingRouter.createCaller({ db, c, user: null })
  try {
    const [trip] = await db.insert(trips).values({
      id: crypto.randomUUID(),
      userId,
      title: 'Review',
      visibility: 'public',
      timeZone: day.timeZone,
      startDate: day.dayUtc,
      endDate: day.dayUtc,
    }).returning()
    const input = { tripId: trip.id, dayUtc: day.dayUtc }
    await db.insert(trackPoints).values([a, b, noise, discarded].map(p => ({ ...p, tsUtc: new Date(p.tsUtc), clientPointId: crypto.randomUUID() })))

    await expect(guest.getDaySummary(day)).rejects.toThrow()
    expect((await member.getDaySummary(day)).summary.review.metroTrips).toBe(1)
    expect((await guest.getTripDaySummary(input)).summary).not.toHaveProperty('review')
    const path = matchMetroGap(a, b)[0]
    for (const { tsUtc } of [a, discarded]) {
      await expect(member.correctActivities({
        ...day,
        removals: [],
        additions: [
          { id: crypto.randomUUID(), sessionId, startedAt: noise.tsUtc, endedAt: noise.tsUtc, activity: 'unknown', geometryAction: 'exclude-manual', point: true },
          { id: crypto.randomUUID(), sessionId, startedAt: tsUtc, endedAt: tsUtc, activity: 'unknown', geometryAction: 'exclude-manual', point: true },
        ],
      })).rejects.toThrow('нельзя исключить')
      expect((await member.getTripDay(input)).corrections).toEqual([])
    }
    await member.correctActivities({
      ...day,
      removals: [],
      additions: [
        { id: crypto.randomUUID(), sessionId, startedAt, endedAt, activity: 'metro', metroRouteKey: path.key },
        { id: crypto.randomUUID(), sessionId, startedAt: noise.tsUtc, endedAt: noise.tsUtc, activity: 'unknown', geometryAction: 'exclude-manual', point: true },
      ],
    })
    const privateDay = await member.getTripDay(input)
    expect(privateDay.rawPoints).toHaveLength(3)
    expect(privateDay.corrections).toHaveLength(2)
    expect((await member.getDaySummary(day)).summary.review.metroTrips).toBe(0)
    const shared = await guest.getTripDay(input)
    expect(shared.canEdit).toBe(false)
    expect(shared.rawPoints).toBeUndefined()
    expect(shared.corrections).toEqual([])
    expect(shared.publicMetroRoutes).toHaveLength(1)
    expect(shared.points.map(p => p.tsUtc)).toEqual([startedAt, endedAt])
  }
  finally {
    await db.delete(users).where(eq(users.id, userId))
    await db.delete(plans).where(eq(plans.id, plan.id))
    await pool.end()
  }
}, 30_000)
