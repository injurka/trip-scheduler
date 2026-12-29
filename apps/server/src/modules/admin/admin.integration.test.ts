import type { Adoption, Events, Overview, PerformanceReport, Visitors } from '@injurka/trip-contract/admin'
import type { SystemReport } from '@injurka/trip-contract/system-report'
import { describe, expect, it } from 'bun:test'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'

// Run this file separately against an empty, migrated test database.
describe.skipIf(!process.env.ADMIN_TEST_DATABASE_URL)('Admin reports', () => {
  it('separates actors, filters journal, computes percentiles and rechecks the live role', async () => {
    process.env.DATABASE_URL = process.env.ADMIN_TEST_DATABASE_URL!
    const { db, pool } = await import('db')
    const { plans, users, telemetryEvents: events } = await import('db/schema')
    const { authUtils } = await import('~/lib/auth.utils')
    const { adminController } = await import('./controller')
    const { createTelemetryController } = await import('../telemetry/ingest')
    const { recorder } = await import('../telemetry/recorder')
    const app = new Hono().route('/admin', adminController).route('/ingest', createTelemetryController())
    const [plan] = await db.insert(plans).values({ name: crypto.randomUUID() }).returning()
    const email = `${crypto.randomUUID()}@example.test`
    const password = crypto.randomUUID()
    const [user] = await db.insert(users).values({
      name: 'Test%Admin',
      email,
      password: await Bun.password.hash(password),
      planId: plan.id,
      role: 'admin',
      emailVerified: new Date(),
    }).returning()
    const guestId = user.id
    const sessionId = crypto.randomUUID()
    function post(path: string, value: unknown, token = '') {
      return app.request(path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-guest-id': guestId,
          'x-session-id': sessionId,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(value),
      })
    }

    try {
      const overview = { days: 7, kind: 'overview' }
      expect((await post('/admin/report', overview)).status).toBe(401)
      const login = await post('/admin/login', { email, password })
      expect(login.status).toBe(200)
      expect(login.headers.get('Cache-Control')).toContain('no-store')
      const { accessToken, admin } = await login.json()
      expect(Object.keys(admin).sort()).toEqual(['id', 'name'])
      const report = (input: unknown) => post('/admin/report', input, accessToken)
      expect((await report({ kind: 'overview', days: 91 })).status).toBe(400)

      const batch = { platform: 'web', events: [{ name: 'page.view', screen: 'trip-info' }, { name: 'app.ready', screen: 'trip-info', durationMs: 1200 }] }
      expect((await post('/ingest', batch)).status).toBe(202)
      const userToken = await authUtils.generateAccessToken(user)
      expect((await post('/ingest', batch, accessToken)).status).toBe(401)
      expect((await post('/admin/report', overview, userToken)).status).toBe(401)
      expect((await post('/ingest', batch, userToken)).status).toBe(202)
      await recorder.flush()
      const op = { source: 'trpc' as const, operation: 'trip.list', userId: user.id, failed: false }
      await db.insert(events).values([
        { ...op, occurredAt: new Date(Date.now() - 86400000) },
        { ...op, occurredAt: new Date(Date.now() - 10 * 86400000) },
        ...Array.from({ length: 30 }, (_, i) => ({ ...op, durationMs: i + 1, failed: i === 0 })),
        { sessionId, source: 'http', operation: '/api/upload', failed: false, bytes: 42, durationMs: 81 },
      ])
      const response = await report(overview)
      expect(response.status).toBe(200)
      const data: Overview = await response.json()
      expect(data.totals).toMatchObject({ users: 1, guests: 1, returning: 1, sessions: 2, views: 2, requests: 32, errors: 1, readyP95: 1200 })
      expect(data.trend).toHaveLength(7)
      expect(data.platforms[0].visitors).toBe(2)
      expect(data.usage[0].hits).toBe(2)

      const directory: Visitors = await (await report({ days: 7, kind: 'visitors', audience: 'all', search: '%', page: 1, sort: 'errors' })).json()
      expect(directory.items).toHaveLength(1)
      expect(directory.items[0]).toMatchObject({ userId: user.id, activeDays: 2, requests: 31 })
      const query = { days: 7, kind: 'events', actor: { kind: 'user', id: user.id }, errors: false }
      const page: Events = await (await report(query)).json()
      expect(page.sessions).toHaveLength(1)
      expect(page.sessions[0]).toMatchObject({ id: sessionId, views: 1, platform: 'web' })
      expect(page.more).toBeTrue()
      expect(page.items).toHaveLength(25)
      const second: Events = await (await report({ ...query, before: page.items.at(-1)?.id })).json()
      expect(second.items).toHaveLength(8)
      expect(second.more).toBeFalse()
      expect(second.items.every(item => item.userId === user.id)).toBeTrue()
      expect(JSON.stringify(second)).not.toContain(email)
      const slow: PerformanceReport = await (await report({ kind: 'performance', days: 7 })).json()
      expect(slow.operations[0]).toMatchObject({ hits: 30, p50: 15, p95: 29, max: 30, errors: 1, bytes: null })
      expect(slow.failures[0].hits).toBe(1)
      const system: SystemReport = await (await report({ kind: 'system', days: 7 })).json()
      expect(system.product.newUsers).toBeGreaterThan(0)

      await db.insert(events).values([3, 2].map(daysAgo => ({
        userId: user.id,
        source: 'client' as const,
        operation: 'page.view',
        failed: false,
        occurredAt: new Date(Date.now() - daysAgo * 86400000),
      })))
      const adoption: Adoption = await (await report({ kind: 'adoption', days: 7 })).json()
      expect(adoption.actions[0]).toMatchObject({ operation: 'trip.list', hits: 30, users: 1, errors: 1 })
      expect(adoption.returns[0]).toMatchObject({ day: 1, eligibleUsers: 1, returnedUsers: 1, eligibleGuests: 0 })
      expect(adoption.returns[1].eligibleUsers).toBe(0)

      await db.update(users).set({ role: 'user' }).where(eq(users.id, user.id))
      expect((await report(overview)).status).toBe(403)
      expect((await post('/admin/login', { email, password })).status).toBe(403)
    }
    finally {
      await db.delete(events).where(eq(events.guestId, guestId))
      await db.delete(events).where(eq(events.sessionId, sessionId))
      await db.delete(users).where(eq(users.id, user.id))
      await db.delete(plans).where(eq(plans.id, plan.id))
      await pool.end()
    }
  }, 15_000)
})
