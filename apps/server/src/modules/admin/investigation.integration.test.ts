import type { Events, IssuesReport, SessionsReport } from '@injurka/trip-contract/admin'
import { describe, expect, it } from 'bun:test'
import { eq, inArray } from 'drizzle-orm'

describe.skipIf(!process.env.ADMIN_TEST_DATABASE_URL)('Admin investigation', () => {
  it('scopes timelines, links only confirmed logins, handles issue conflicts and regression', async () => {
    process.env.DATABASE_URL = process.env.ADMIN_TEST_DATABASE_URL!
    const { db, pool } = await import('db')
    const { users, plans, trips, telemetryEvents: events, adminIssues, adminActionHistory } = await import('db/schema')
    const { readAttention } = await import('./monitoring')
    const { authUtils } = await import('~/lib/auth.utils')
    const { adminController } = await import('./controller')
    const [plan] = await db.insert(plans).values({ name: crypto.randomUUID() }).returning()
    const [user] = await db.insert(users).values({ planId: plan.id, role: 'admin', name: 'Тест' }).returning()
    const actor = { kind: 'user' as const, id: user.id }
    const token = await authUtils.generateAdminToken({ id: user.id })
    const post = (body: unknown, path = 'report', auth = token) => adminController.request(`/${path}`, {
      method: 'POST',
      headers: { 'authorization': `Bearer ${auth}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    const guestId = crypto.randomUUID()
    const sessionId = crypto.randomUUID()
    const deviceId = crypto.randomUUID()
    const latestSession = crypto.randomUUID()
    const operation = `test.${crypto.randomUUID()}`
    const now = new Date(Date.now() - 300_000)
    const earlier = new Date(now.getTime() - 5_000)
    const sample = { userId: user.id, sessionId, operation, failed: true, source: 'client' as const, release: '2.61.0', code: 'vue', platform: 'web', stack: 'js:40:4' }
    try {
      await db.insert(events).values([
        { ...sample, occurredAt: now, browser: 'Chrome', lastSyncAt: earlier, deviceId, queueSize: 8 },
        { ...sample, occurredAt: earlier, stack: 'js:20:2', browser: 'Safari' },
        { ...sample, userId: null, stack: null, guestId, linkedUserId: user.id, source: 'trpc', operation: 'user.signIn', failed: false },
      ])
      const sessions = { kind: 'sessions', actor, days: 7, page: 1 }
      const profile: SessionsReport = await (await post(sessions)).json()
      expect(profile.profile?.summary.errors).toBe(2)
      expect(profile.profile?.sync).toEqual([{ deviceId, observedAt: now.toISOString(), lastSyncAt: earlier.toISOString(), queueSize: 8 }])
      expect(profile.profile?.latestSessionId).toBe(sessionId)
      expect(profile.profile?.latestFailure).toMatchObject({ operation, occurredAt: now.toISOString() })
      expect(profile.items[0].browser).toBe('Chrome')
      expect(profile.profile?.links[0]).toMatchObject({ actor: { kind: 'guest', id: guestId }, sessionId })
      expect(profile.profile?.account?.trips).toBe(0)
      expect(profile.items[0].events).toBe(2)
      const details: SessionsReport = await (await post({ ...sessions, sessionId })).json()
      expect(details.timeline.map(row => row.occurredAt)).toEqual([earlier.toISOString(), now.toISOString()])
      expect(details.timeline[0]).not.toHaveProperty('deviceId')
      expect(details.timeline[0]).not.toHaveProperty('resultId')
      const next: SessionsReport = await (await post({ ...sessions, sessionId, after: details.timeline[0].id })).json()
      expect(next.timeline).toHaveLength(1)
      expect((await post({ ...sessions, sessionId, actor: undefined })).status).toBe(400)
      const lookup = async (text: string) => (await post({ text }, 'lookup')).json()
      expect(await lookup(user.id)).toContainEqual({ kind: 'user', id: user.id, title: 'Тест', userId: user.id })
      expect(await lookup(sessionId)).toContainEqual(expect.objectContaining({ kind: 'session', id: sessionId, actor }))
      const privateId = crypto.randomUUID()
      const tripId = crypto.randomUUID()
      const base = { userId: user.id, startDate: '2026-01-01', endDate: '2026-01-02' }
      await db.insert(trips).values([
        { ...base, id: privateId, title: 'Скрытый план' },
        { ...base, id: tripId, title: 'Открытый план', visibility: 'public' },
      ])
      expect(await lookup(tripId)).toEqual([{ kind: 'trip', id: tripId, userId: user.id, title: 'Открытый план' }])
      expect(await lookup(privateId)).toEqual([{ kind: 'trip', id: privateId, userId: user.id, title: null }])
      expect(await lookup('Скрытый план')).toEqual([])
      const range = { from: earlier.toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) }
      const window = { from: now.toISOString(), to: now.toISOString() }
      const scoped = { days: 7, range, platform: 'web' }
      const journalQuery = { ...scoped, kind: 'events', errors: true, actor, window }
      expect((await (await post(journalQuery)).json()).items).toHaveLength(1)
      expect((await (await post({ ...journalQuery, platform: 'ios' })).json()).items).toHaveLength(0)
      const releases = { ...scoped, kind: 'releases' }
      expect((await (await post(releases)).json()).releases).toHaveLength(1)
      expect((await (await post({ ...releases, platform: 'ios' })).json()).releases).toHaveLength(0)
      expect((await (await post({ ...releases, range: { from: '2000-01-01', to: '2000-01-02' } })).json()).releases).toHaveLength(0)
      const issues = { days: 7, kind: 'issues', page: 1, search: operation }
      const readIssues = async () => (await post(issues)).json() as Promise<IssuesReport>
      const initial = await readIssues()
      expect(initial.groups).toHaveLength(2)
      const item = initial.groups.find(row => row.stack === sample.stack)!
      expect(item.daily[0].hits).toBe(1)
      expect(item.lastActor).toEqual(actor)
      const command = { state: 'resolved', eventId: item.eventId, revision: null }
      expect((await post(command, 'issue', '')).status).toBe(401)
      expect((await post(command, 'issue')).status).toBe(200)
      expect((await post(command, 'issue')).status).toBe(409)
      expect((await readIssues()).groups.find(row => row.eventId === item.eventId)?.state).toBe('resolved')
      // Move the fix back into the fixture's occurrence timeline.
      await db.update(adminIssues).set({ updatedAt: new Date(now.getTime() + 1000) }).where(eq(adminIssues.updatedBy, user.id))
      await db.insert(events).values({ ...sample, occurredAt: new Date(now.getTime() + 2000), release: '2.62.0' })
      const regression = (await readIssues()).groups[0]
      expect(regression).toMatchObject({ state: 'new', regressed: true, hits: 2, visitors: 1 })
      expect(regression.releaseCounts).toHaveLength(2)
      expect((await readAttention(earlier, new Date())).regressions).toBe(1)
      const repeated: IssuesReport = await (await post({ ...issues, state: 'regressed' })).json()
      expect(repeated.groups).toHaveLength(1)
      expect(repeated.groups[0].eventId).toBe(regression.eventId)
      expect((await (await post({ ...issues, state: 'resolved' })).json()).groups).toHaveLength(0)
      const groupEvents: Events = await (await post({ kind: 'events', days: 7, errors: true, actor, operation, frame: 'js:40:4' })).json()
      expect(groupEvents.items).toHaveLength(2)
      const journal: Events = await (await post({ kind: 'events', days: 7, errors: true, actor, release: '2.62.0', code: 'vue', status: null })).json()
      expect(journal.items).toHaveLength(1)
      expect(journal.items[0].release).toBe('2.62.0')

      // The tie goes to the higher ID. A later offline delivery must advance
      // the status cursor without replacing the most recent crash or its stack.
      const occurredAt = new Date(now.getTime() + 2000)
      const stack = `${sample.stack}\njs:55:2`
      const [lastCrash] = await db.insert(events).values({
        ...sample,
        userId: null,
        guestId,
        sessionId: latestSession,
        stack,
        occurredAt,
      }).returning({ id: events.id })
      const resolved = { state: 'resolved', eventId: lastCrash.id, revision: regression.revision, reason: 'Исправлено в релизе' }
      expect((await post(resolved, 'issue')).status).toBe(200)
      const [offline] = await db.insert(events).values({ ...sample, occurredAt: earlier }).returning({ id: events.id })
      const replayed = (await readIssues()).groups[0]
      expect(replayed).toMatchObject({
        eventId: offline.id,
        lastEventId: lastCrash.id,
        lastSeen: occurredAt.toISOString(),
        lastActor: { kind: 'guest', id: guestId },
        sessionId: latestSession,
        stack,
        state: 'resolved',
        regressed: false,
        delayed: { occurredAt: earlier.toISOString(), release: sample.release },
        updatedBy: 'Тест',
        hits: 4,
      })
      expect((await readAttention(earlier, new Date())).regressions).toBe(0)
      expect((await post({ ...issues, sort: 'visitors' })).status).toBe(200)
      const actions = await db.select().from(adminActionHistory).where(eq(adminActionHistory.adminId, user.id))
      expect(actions).toHaveLength(2)
      expect(actions.some(row => row.reason === resolved.reason)).toBeTrue()
      expect((await post({ ...resolved, eventId: replayed.eventId, revision: replayed.revision }, 'issue')).status).toBe(200)
      expect((await readIssues()).groups[0]).toMatchObject({ eventId: offline.id, state: 'resolved', regressed: false, sessionId: latestSession })
      expect((await (await post({ ...issues, state: 'regressed' })).json()).groups).toHaveLength(0)
      const current = (await readIssues()).groups[0]
      const assign = { eventId: current.eventId, revision: current.revision, state: 'investigating' }
      expect((await post(assign, 'issue')).status).toBe(200)
      expect((await post(assign, 'issue')).status).toBe(409)
      expect((await readIssues()).groups[0]).toMatchObject({ state: 'investigating', updatedBy: 'Тест' })
      const context = await db.insert(events).values(Array.from({ length: 110 }, () => ({
        ...sample,
        occurredAt,
        failed: false,
      }))).returning({ id: events.id })
      const focus = { ...sessions, sessionId, focus: context[7].id }
      const page: SessionsReport = await (await post(focus)).json()
      expect(page.timeline.map(row => row.id)).toEqual(context.slice(2, 102).map(row => row.id))
      expect(page.moreEvents).toBeTrue()
      const after = page.timeline.at(-1)!.id
      expect((await post({ ...focus, after })).status).toBe(400)
      expect((await post({ ...sessions, focus: context[7].id })).status).toBe(400)
      const tail: SessionsReport = await (await post({ ...sessions, sessionId, after })).json()
      expect(tail.timeline.map(row => row.id)).toEqual(context.slice(102).map(row => row.id))
      expect(tail.moreEvents).toBeFalse()
      expect((await (await post({ ...focus, focus: lastCrash.id })).json()).timeline).toHaveLength(0)
      expect((await (await post({ ...focus, errors: true })).json()).timeline).toHaveLength(0)
      expect((await post({ kind: 'overview', days: 7, range: { from: '2024-01-01', to: '2025-01-01' } })).status).toBe(400)
      expect((await post({ kind: 'overview', days: 7, range: { from: '2024-01-01', to: '2024-01-02' }, compare: { from: '2023-12-01', to: '2023-12-02' } })).status).toBe(200)
      await db.update(users).set({ role: 'user' }).where(eq(users.id, user.id))
      expect((await post({ text: sessionId }, 'lookup')).status).toBe(403)
      expect((await post(command, 'issue')).status).toBe(403)
    }
    finally {
      await db.delete(adminActionHistory).where(eq(adminActionHistory.adminId, user.id))
      await db.delete(adminIssues).where(eq(adminIssues.updatedBy, user.id))
      await db.delete(events).where(inArray(events.sessionId, [sessionId, latestSession]))
      await db.delete(users).where(eq(users.id, user.id))
      await db.delete(plans).where(eq(plans.id, plan.id))
      await pool.end()
    }
  })
})
