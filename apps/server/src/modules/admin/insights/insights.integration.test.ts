import { describe, expect, it } from 'bun:test'
import { eq } from 'drizzle-orm'

// Run against a separate, migrated database. All data is local to this test.
describe.skipIf(!process.env.ADMIN_TEST_DATABASE_URL)('Admin product analytics', () => {
  it('orders journeys, censors incomplete returns, separates trips and provider attempts', async () => {
    process.env.DATABASE_URL = process.env.ADMIN_TEST_DATABASE_URL!
    const { db, pool } = await import('db')
    const { aiAttempts, days, activities, llmModels, llmTokenUsage, plans, telemetryEvents, trips, users } = await import('db/schema')
    const { tripService } = await import('~/modules/trip/trip.service')
    const { createInProcessTransport } = await import('~/modules/ai-trip/in-process.transport')
    const { TripSchema } = await import('~/modules/trip/trip.schemas')
    const { getAiReport, getFunnelsReport, getOverviewInsights, getRetentionReport, getTripsReport } = await import('./index')
    const day = 86_400_000
    const today = new Date()
    today.setUTCHours(0, 0, 0, 0)
    const start = new Date(today.getTime() - 3 * day)
    const end = new Date()
    const time = (ms: number) => new Date(start.getTime() + ms)
    const model = crypto.randomUUID()
    const id = crypto.randomUUID()
    const sessionId = crypto.randomUUID()
    const [plan] = await db.insert(plans).values({ name: model, maxTrips: 8 }).returning()
    try {
      await db.insert(users).values({ id, createdAt: start, planId: plan.id })
      const empty = await getAiReport(start, end)
      expect(empty.totals).toMatchObject({ requests: 0, inputTokens: 0, outputTokens: 0, estimatedUsd: 0 })
      expect(empty.provider).toMatchObject({ p95: null, averageMs: null, attempts: 0 })
      const event = (ms: number, operation: string, screen?: string) => ({
        occurredAt: time(ms),
        userId: id,
        sessionId,
        source: screen ? 'client' as const : 'trpc' as const,
        operation,
        screen,
        failed: false,
      })
      await db.insert(telemetryEvents).values([
        event(0, 'page.view', 'trip-list'),
        event(20, 'page.view', 'trip-list'),
        event(50, 'trip.create'),
        event(50, 'page.view', 'trip-info'),
        event(60, 'trip.section', 'day'),
        { ...event(70, 'activity.create'), failed: true },
        { ...event(90, 'app.ready', 'trip-info'), durationMs: 456 },
        { ...event(day, 'page.view', 'trip-list'), sessionId: crypto.randomUUID() },
        { ...event(-day, 'page.view', 'trip-info'), userId: null, guestId: id },
        { ...event(50, 'page.view', 'trip-list'), userId: null, guestId: id },
        { ...event(100, 'page.view', 'trip-info'), userId: null, guestId: id },
        { ...event(110, 'trip.create'), userId: null, guestId: id },
      ])
      const tripId = crypto.randomUUID()
      const trip = { title: 'test', startDate: '2025-01-01', endDate: '2025-01-01', userId: id, createdAt: time(100) }
      await db.insert(trips).values([
        { ...trip, id: tripId, creationSource: 'import' },
        { ...trip, id: crypto.randomUUID() },
        { ...trip, id: crypto.randomUUID(), creationSource: 'ai' },
        { ...trip, id: crypto.randomUUID(), creationSource: 'manual' },
      ])
      const dayId = crypto.randomUUID()
      await db.insert(days).values({ id: dayId, title: 'test', tripId })
      await db.insert(activities).values([1, 2].map(n => ({
        id: crypto.randomUUID(),
        title: String(n),
        dayId,
        startTime: '10:00',
        endTime: '11:00',
      })))

      const overview = await getOverviewInsights(start, end, time(-day), time(-1))
      expect(overview).toMatchObject({
        registrations: 1,
        trips: 4,
        dau: 0,
        wau: 2,
        mau: 2,
        sessionMs: 50,
        previous: { visitors: 1, views: 1, requests: 0, trips: 0, sessionMs: 0 },
      })
      expect(overview.trend[0]).toMatchObject({ registrations: 1, trips: 4, sessionMs: 75, readyP95: 456 })
      expect(overview.heatmap.reduce((total, row) => total + row.views, 0)).toBe(6)
      expect(overview.problems[0]).toMatchObject({ operation: 'activity.create', hits: 1 })
      const hourly = await getOverviewInsights(start, time(day - 1), time(-2 * day), time(-1))
      expect(hourly.trend).toHaveLength(24)
      expect(hourly.trend[0]).toMatchObject({ registrations: 1, trips: 4, sessionMs: 75, readyP95: 456 })
      expect(hourly.trend[1]).toMatchObject({ registrations: 0, trips: 0, sessionMs: null, readyP95: null })
      expect(hourly.previous).toMatchObject({ visitors: 1, views: 1 })
      const people = await getRetentionReport(start, end)
      expect(people.cohorts).toHaveLength(1)
      expect(people.cohorts[0]).toMatchObject({ users: 1, guests: 0, returns: [{ users: 1, guests: 0 }, null, null, null, null] })
      const funnels = await getFunnelsReport(start, end)
      const journeys = funnels.funnels.find(f => f.steps[1].operation === 'trip.create')!
      expect(journeys.steps.map(step => step.visitors)).toEqual([2, 2, 1])
      expect(funnels.openings.find(row => row.screen === 'day')).toMatchObject({ hits: 1, withoutAction: 1 })
      expect(funnels.openings.find(row => row.screen === 'trip-list')).toMatchObject({ hits: 4, visitors: 2, withoutAction: 3 })
      const dayFlow = funnels.funnels.find(f => f.steps[2].operation === 'activity.create')!
      expect(dayFlow.steps.map(step => step.visitors)).toEqual([2, 1, 0])
      expect(funnels.features.find(row => row.operation === 'activity.create')).toMatchObject({ hits: 0, visitors: 0, errors: 1 })
      expect(funnels.features.find(row => row.operation === 'trip.create')).toMatchObject({ hits: 2, visitors: 2, errors: 0 })
      const noSteps = await getFunnelsReport(time(-3 * day), time(-2 * day))
      expect(noSteps.funnels.every(row => row.steps.every(step => step.visitors === 0))).toBeTrue()
      expect(noSteps.openings).toEqual([])
      const travel = await getTripsReport(start, end)
      expect(travel).toMatchObject({ total: 4, authors: 1, shared: 0, published: 0 })
      expect(travel.sources.map(s => s.count)).toEqual([1, 1, 1, 1])
      expect(travel.sources[1]).toMatchObject({ activities: 2, days: 1, draft: 1 })
      await db.insert(llmModels).values({ id: model, costPerMillionInputTokens: 1, costPerMillionOutputTokens: 2 })
      await db.insert(llmTokenUsage).values({ model, userId: id, operation: 'test', inputTokens: 10, outputTokens: 20, createdAt: today })
      await db.insert(aiAttempts).values([
        { model, kind: 'initial', durationMs: 90, createdAt: start, errorCode: 'HTTP_429' },
        { model, kind: 'fallback', durationMs: 10, createdAt: start },
      ])
      const ai = await getAiReport(start, end)
      expect(ai.current).toMatchObject({ todayUsd: 0.00005, weekUsd: 0.00005, monthUsd: 0.00005 })
      expect(ai.totals).toMatchObject({ inputTokens: 10, outputTokens: 20, requests: 1, estimatedUsd: 0.00005 })
      expect(ai.provider).toMatchObject({ attempts: 2, errors: 1, fallback: 1, averageMs: 50, p95: 90 })
      expect(ai.failures[0].errorCode).toBe('HTTP_429')
      expect(ai.current.forecastUsd).toBeGreaterThanOrEqual(ai.current.monthUsd)

      // An earlier report keeps current calendar costs but excludes today's tokens.
      const historic = await getAiReport(start, time(day - 1))
      expect(historic.current.todayUsd).toBe(ai.current.todayUsd)
      expect(historic.totals.estimatedUsd).toEqual(0)
      await db.insert(llmTokenUsage).values([
        { model, userId: id, operation: 'test:repair', inputTokens: 1, outputTokens: 0, createdAt: start },
        { model, userId: id, operation: 'test', inputTokens: 1_000_000, outputTokens: 0, createdAt: time(-1) },
      ])
      const combined = await getAiReport(start, end)
      expect(combined.totals.estimatedUsd).toBeCloseTo(0.000051, 9)
      expect(combined.models[0]).toMatchObject({ requests: 2, users: 1 })
      expect(combined.features).toHaveLength(2)
      expect(combined.trend[0]).toMatchObject({ requests: 1, estimatedUsd: 0.000001 })
      expect(combined.trend[1]).toMatchObject({ requests: 0, estimatedUsd: 0 })

      for (const creationSource of ['manual', 'import', undefined] as const) {
        const created = await tripService.create({ title: 'test', creationSource }, id)
        expect(TripSchema.parse(created)).not.toHaveProperty('creationSource')
        const [stored] = await db.select({ source: trips.creationSource }).from(trips).where(eq(trips.id, created.id))
        expect(stored.source).toBe(creationSource ?? null)
      }
      const generated = await createInProcessTransport(id).createTrip({ title: 'test' })
      const [stored] = await db.select({ source: trips.creationSource }).from(trips).where(eq(trips.id, generated.id))
      expect(stored.source).toBe('ai')
      const created = await getTripsReport(start, new Date())
      expect(created.sources.map(s => s.count)).toEqual([2, 2, 2, 2])
      expect(created.shared).toBe(0)
    }
    finally {
      await db.delete(aiAttempts).where(eq(aiAttempts.model, model))
      await db.delete(telemetryEvents).where(eq(telemetryEvents.guestId, id))
      await db.delete(users).where(eq(users.id, id))
      await db.delete(llmModels).where(eq(llmModels.id, model))
      await db.delete(plans).where(eq(plans.id, plan.id))
      await pool.end()
    }
  }, 15_000)
})
