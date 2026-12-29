import type { Adoption, Events, Overview, PerformanceReport, SessionsReport, Visitors } from '@injurka/trip-contract/admin'
import type { SystemReport } from '@injurka/trip-contract/system-report'
import { trpcServer } from '@hono/trpc-server'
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
    const { geoIpMiddleware } = await import('../telemetry/geoip')
    const { createTelemetryController } = await import('../telemetry/ingest')
    const { recorder } = await import('../telemetry/recorder')
    const geoIp = geoIpMiddleware(address => address === '8.8.8.8'
      ? { country: { iso_code: 'RU' }, city: { names: { ru: 'Казань' } } }
      : { country: { iso_code: 'NP' } })
    const app = new Hono().use('*', geoIp).route('/admin', adminController).route('/ingest', createTelemetryController())
    const [plan] = await db.insert(plans).values({ name: crypto.randomUUID() }).returning()
    const email = `${crypto.randomUUID()}@example.test`
    const password = crypto.randomUUID()
    const [user] = await db.insert(users).values({
      name: 'Test%Admin',
      avatarUrl: 'https://avatars.githubusercontent.com/u/123?v=4',
      email,
      password: await Bun.password.hash(password),
      planId: plan.id,
      role: 'admin',
      emailVerified: new Date(),
    }).returning()
    const guestId = user.id
    const sessionId = crypto.randomUUID()
    function post(path: string, value: unknown, token = '', address = '127.0.0.1') {
      return app.request(path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-guest-id': guestId,
          'x-session-id': sessionId,
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(value),
      }, { requestIP: () => ({ address }) })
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
      const empty = await (await report({ kind: 'settings', days: 7 })).json()
      expect(empty.freshness).toMatchObject({ enabled: true, lastReceivedAt: null })

      const batch = { platform: 'web', events: [{ name: 'page.view', screen: 'trip-info' }, { name: 'app.ready', screen: 'trip-info', durationMs: 1200 }] }
      const guestEnvironment = { timeZone: 'Asia/Kathmandu', language: 'ne', browser: 'Safari', os: 'iOS' }
      const userEnvironment = { timeZone: 'Europe/Moscow', language: 'ru', browser: 'Firefox', os: 'Linux' }
      expect((await post('/ingest', { ...batch, ...guestEnvironment }, '', '2606:4700:4700::1111')).status).toBe(202)
      const userToken = await authUtils.generateAccessToken(user)
      expect((await post('/ingest', batch, accessToken)).status).toBe(401)
      expect((await post('/admin/report', overview, userToken)).status).toBe(401)
      expect((await post('/ingest', { ...batch, ...userEnvironment }, userToken, '8.8.8.8')).status).toBe(202)
      await recorder.flush()
      const op = { source: 'trpc' as const, operation: 'trip.list', userId: user.id, failed: false, platform: 'tauri' }
      await db.insert(events).values([
        { ...op, occurredAt: new Date(Date.now() - 86400000) },
        { ...op, occurredAt: new Date(Date.now() - 10 * 86400000) },
        ...Array.from({ length: 30 }, (_, i) => ({ ...op, durationMs: i + 1, failed: i === 0 })),
        { sessionId, source: 'http', operation: '/api/upload', failed: false, bytes: 42, durationMs: 81 },
      ])
      const response = await report(overview)
      expect(response.status).toBe(200)
      const past = await (await report({ kind: 'overview', days: 1, range: { from: '2021-01-01', to: '2021-01-01' } })).json()
      expect(past.totals.views).toBe(0)
      expect(Date.parse(past.freshness.lastReceivedAt)).toBeGreaterThanOrEqual(Date.parse(empty.freshness.generatedAt))
      expect(Date.parse(past.freshness.generatedAt)).toBeGreaterThanOrEqual(Date.parse(past.freshness.lastReceivedAt))
      const data: Overview = await response.json()
      expect(data.totals).toMatchObject({ users: 1, guests: 1, returning: 1, sessions: 2, views: 2, requests: 32, errors: 1, readyP95: 1200 })
      expect(data.trend).toHaveLength(7)
      expect(data.platforms[0].visitors).toBe(2)
      expect(data.usage[0].hits).toBe(2)

      const directory: Visitors = await (await report({ days: 7, kind: 'visitors', audience: 'all', search: '%', page: 1, sort: 'errors' })).json()
      expect(directory.items).toHaveLength(1)
      expect(directory.items[0]).toMatchObject({ userId: user.id, activeDays: 2, requests: 31 })
      expect(directory.items[0].avatarUrl).toBe('https://avatars.githubusercontent.com/u/123')
      expect(directory.items[0].environment).toMatchObject({ ...userEnvironment, platform: 'web', screen: 'trip-info' })
      expect(directory.items[0].environment?.geo).toMatchObject({ countryCode: 'RU', city: 'Казань', observedAt: expect.any(String) })
      const all: Visitors = await (await report({ days: 7, kind: 'visitors', audience: 'all', search: '', page: 1, sort: 'recent' })).json()
      // The guest and account deliberately share the same UUID and session.
      const guest = all.items.find(item => item.guestId === guestId)
      expect(guest).toMatchObject({ avatarUrl: null, name: null, environment: guestEnvironment })
      expect(guest?.environment?.geo).toMatchObject({ countryCode: 'NP', city: null, observedAt: expect.any(String) })
      const sessionQuery = { days: 7, kind: 'sessions', actor: { kind: 'user', id: user.id }, page: 1 }
      const sessions: SessionsReport = await (await report(sessionQuery)).json()
      expect(sessions.profile?.summary).toEqual(directory.items[0])
      expect(sessions.items[0].geo).toEqual(directory.items[0].environment?.geo)
      expect(sessions.profile?.geography?.history[0]).toMatchObject(directory.items[0].environment!.geo!)
      const session: SessionsReport = await (await report({ ...sessionQuery, sessionId })).json()
      expect(session.timeline).toHaveLength(2)
      expect(session.items[0].geo).toEqual(sessions.items[0].geo)
      const query = { days: 7, kind: 'events', actor: { kind: 'user', id: user.id }, errors: false }
      const page: Events = await (await report(query)).json()
      expect(page.visitor).toEqual(directory.items[0])
      expect(page.sessions).toHaveLength(1)
      expect(page.sessions[0]).toMatchObject({ id: sessionId, views: 1, platform: 'web' })
      expect(page.more).toBeTrue()
      expect(page.items).toHaveLength(25)
      const second: Events = await (await report({ ...query, before: page.items.at(-1)?.id })).json()
      expect(second.items).toHaveLength(8)
      expect(second.more).toBeFalse()
      expect(second.items.every(item => item.userId === user.id)).toBeTrue()
      for (const item of [...second.items, ...session.timeline]) {
        expect(item).not.toHaveProperty('timeZone')
        expect(item).not.toHaveProperty('language')
        expect(item).not.toHaveProperty('geoCountryCode')
        expect(item).not.toHaveProperty('geoCity')
        expect(item).not.toHaveProperty('contentId')
        expect(item).not.toHaveProperty('dayId')
        expect(item).not.toHaveProperty('geo')
      }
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

      const { createContext, publicProcedure, router } = await import('~/lib/trpc')
      const trips = [{ name: 'Тест 🗺️' }]
      const api = new Hono().use('/trpc/*', trpcServer({
        createContext,
        router: router({
          trip: router({ list: publicProcedure.query(() => trips) }),
          user: router({ me: publicProcedure.query(() => null) }),
        }),
      }))
      const responses = await api.request('/trpc/trip.list,user.me?batch=1', {
        headers: { 'x-guest-id': guestId, 'x-session-id': sessionId },
      })
      expect(await responses.json()).toEqual([{ result: { data: trips } }, { result: { data: null } }])
      expect((await post('/ingest', { platform: 'web', events: [
        { name: 'page.load', screen: 'trip-list', durationMs: 120, bytes: 2048 },
      ] })).status).toBe(202)
      await recorder.flush()
      const journal: Events = await (await report({ ...query, actor: { kind: 'guest', id: guestId } })).json()
      expect(journal.visitor?.environment?.geo).toEqual(guest?.environment?.geo)
      expect(journal.sessions[0].geo).toEqual(guest?.environment?.geo)
      const tripBytes = new TextEncoder().encode(JSON.stringify(trips)).length
      expect(journal.items.find(item => item.operation === 'trip.list')?.bytes).toBe(tripBytes)
      expect(journal.items.find(item => item.operation === 'user.me')?.bytes).toBe(4)
      expect(journal.items.find(item => item.operation === 'page.load')?.bytes).toBe(2048)
      expect(JSON.stringify(journal)).not.toContain(trips[0].name)
      const measured: PerformanceReport = await (await report({ kind: 'performance', days: 7 })).json()
      expect(measured.operations.find(item => item.operation === 'trip.list')?.bytes).toBe(tripBytes)
      expect(measured.network?.bytes).toBe(42)

      const observedAt = Date.now()
      expect((await post('/ingest', {
        platform: 'mobile-web',
        timeZone: 'Asia/Singapore',
        events: [
          { name: 'trip.section', screen: 'map', occurredAt: observedAt },
          { name: 'page.cls', screen: 'trip-list', cls: 0.1, occurredAt: observedAt },
          { name: 'page.view', screen: 'about', occurredAt: observedAt - 60_000 },
        ],
      }, userToken)).status).toBe(202)
      await recorder.flush()
      const updated: Events = await (await report({ ...query, errors: true })).json()
      expect(updated.visitor?.environment).toEqual({
        platform: 'mobile-web',
        timeZone: 'Asia/Singapore',
        screen: 'map',
        observedAt: new Date(observedAt).toISOString(),
        os: null,
        browser: null,
        release: null,
        language: null,
        geo: directory.items[0].environment?.geo,
      })

      const content = { tab: 'profile', scope: 'others', page: 1 }
      const audience = { kind: 'sessions', actor: { kind: 'user', id: user.id }, days: 7, page: 1, content }
      expect((await post('/admin/report', audience)).status).toBe(401)
      expect((await report({ ...audience, actor: { kind: 'guest', id: guestId } })).status).toBe(400)
      expect((await report({ ...audience, sessionId })).status).toBe(400)
      const view = { name: 'content.view', screen: 'user-profile', contentId: user.id, clientEventId: crypto.randomUUID() }
      expect((await post('/ingest', { platform: 'web', events: [view, view] })).status).toBe(202)
      await recorder.flush()
      const profile: SessionsReport = await (await report(audience)).json()
      expect(profile.content?.totals).toMatchObject({ users: 0, guests: 1, views: 1 })
      expect(profile.content?.viewers[0]).toMatchObject({ actor: { kind: 'guest', id: guestId }, sessionId })
      expect(profile.items).toHaveLength(0)
      const log: Events = await (await report({ kind: 'events', days: 7, errors: false, operation: 'content.view' })).json()
      expect(log.items).toHaveLength(1)
      expect(log.items[0]).not.toHaveProperty('contentId')

      await db.update(users).set({ role: 'user' }).where(eq(users.id, user.id))
      expect((await report(audience)).status).toBe(403)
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
