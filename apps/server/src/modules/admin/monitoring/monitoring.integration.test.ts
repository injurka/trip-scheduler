import { expect, it } from 'bun:test'
import { eq, gte, inArray } from 'drizzle-orm'

// Run separately on a fresh, migrated test database. persistSample never calls Telegram.
it.skipIf(!process.env.ADMIN_TEST_DATABASE_URL)('persists minute samples, gates delivery and recovers incidents in PostgreSQL', async () => {
  process.env.DATABASE_URL = process.env.ADMIN_TEST_DATABASE_URL!
  const { db, pool } = await import('db')
  expect(pool.options.connectionString).toBe(process.env.ADMIN_TEST_DATABASE_URL)
  const { monitoringSamples, monitoringIncidents, monitoringRules } = await import('db/monitoring')
  const { llmModels, llmTokenUsage, plans, telemetryEvents, users } = await import('db/schema')
  const { measureDbQuery } = await import('~/lib/db-monitoring')
  const { runMonitoringCommand, getAlertsReport, getIncidentsReport, getInfrastructureReport } = await import('./index')
  const { persistSample, pruneMonitoring } = await import('./collector')
  const { createRuntimeSampler } = await import('./runtime')
  const { recorder } = await import('../../telemetry/recorder')
  const { adminController } = await import('../controller')
  const { authUtils } = await import('~/lib/auth.utils')
  expect(await db.$count(monitoringSamples)).toBe(0)
  expect(await db.$count(monitoringIncidents)).toBe(0)
  expect(await db.$count(monitoringRules)).toBe(0)
  const start = new Date('2026-01-02T00:00:00Z')
  const minute = (n: number) => new Date(start.getTime() + n * 60000)
  const guestIds = Array.from({ length: 5 }, () => crypto.randomUUID())
  const admin = crypto.randomUUID()
  const token = await authUtils.generateAdminToken({ id: admin })
  const post = (body: unknown, auth = token) => adminController.request('/monitoring', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const model = crypto.randomUUID()
  const [plan] = await db.insert(plans).values({ name: model }).returning()
  const runtime = createRuntimeSampler()
  const collect = (n: number) => persistSample(minute(n), runtime, true)
  try {
    await db.insert(users).values({ id: admin, role: 'admin', planId: plan.id })
    await db.insert(llmModels).values({ id: model, costPerMillionInputTokens: 2 })
    await db.insert(llmTokenUsage).values({
      model,
      userId: admin,
      inputTokens: 1000000,
      outputTokens: 0,
      operation: 'test',
      createdAt: minute(1),
    })
    const events = Array.from({ length: 50 }, (_, i) => ({
      guestId: guestIds[i % 5],
      source: 'trpc' as const,
      operation: 'trip.list',
      failed: i < 5,
      durationMs: i + 1,
      createdAt: minute(2),
      occurredAt: minute(2),
    }))
    await db.insert(telemetryEvents).values(events)
    await db.insert(telemetryEvents).values(guestIds.map(guestId => ({
      source: 'client' as const,
      operation: 'client.error',
      failed: true,
      guestId,
      createdAt: minute(2),
      occurredAt: minute(-120),
    })))
    const rule = { kind: 'saveRule', metric: 'errorPercent', threshold: 10, enabled: true, telegram: true, revision: 0 } as const
    expect((await post(rule, '')).status).toBe(401)
    expect((await post({ ...rule, threshold: 110 })).status).toBe(400)
    const saved = await Promise.all([post(rule), post(rule)])
    expect(saved.map(result => result.status).sort()).toEqual([200, 409])
    expect(await runMonitoringCommand({ ...rule, metric: 'dailyUsd', threshold: 2, telegram: false }, admin)).toEqual({ ok: true })
    await measureDbQuery('users', 'select', () => Bun.sleep(300))
    expect(recorder.enqueue(Array.from({ length: 2100 }, (_, i) => events[i % events.length]))).toBeFalse()
    expect(await collect(3)).toEqual([expect.objectContaining({ metric: 'errorPercent' })])
    expect(await collect(3)).toEqual([])
    expect(await collect(4)).toEqual([])
    expect(await db.$count(monitoringSamples)).toBe(2)
    const infra = await getInfrastructureReport(start, minute(5))
    expect(infra.latest).toMatchObject({ p95Ms: 48, p99Ms: 50, requests: 50, errorPercent: 10, dropped: 2100 })
    expect(infra.trend[0]).toMatchObject({ p95Ms: 48, p99Ms: 50 })
    expect(infra.slow.some(row => row.table === 'users' && row.calls === 1)).toBeTrue()
    expect(infra.tables.length).toBeGreaterThan(0)
    const config = await getAlertsReport(start, minute(5))
    expect(config.rules.find(row => row.metric === 'dailyUsd')).toMatchObject({ value: 2, active: 1 })
    expect(config.rules.find(row => row.metric === 'newErrorVisitors')).toMatchObject({ value: 5, active: 1 })
    expect(JSON.stringify(config)).not.toContain(admin)
    const first = await getIncidentsReport(start, minute(5))
    expect(first.active).toBe(4)
    expect(first.items.find(row => row.metric === 'newErrorVisitors')?.detail).toContain('trip.list')
    const id = first.items.find(row => row.metric === 'errorPercent')!.id
    expect((await post({ kind: 'closeIncident', id })).status).toBe(200)
    expect((await runMonitoringCommand({ kind: 'closeIncident', id }, admin)).ok).toBeFalse()
    guestIds.push(crypto.randomUUID())
    await db.insert(telemetryEvents).values(guestIds.map(guestId => ({
      source: 'client' as const,
      operation: 'network.error',
      failed: true,
      guestId,
      createdAt: minute(3),
      occurredAt: minute(3),
    })))
    await collect(5)
    const simultaneous = await getIncidentsReport(start, minute(6))
    expect(simultaneous.active).toBe(3)
    expect(simultaneous.items.filter(row => row.metric === 'newErrorVisitors')).toHaveLength(1)
    await collect(9)
    expect((await getIncidentsReport(start, minute(10))).active).toBe(1)
    await db.insert(telemetryEvents).values(events.map(row => ({ ...row, createdAt: minute(10), occurredAt: minute(10) })))
    expect(await collect(11)).toEqual([])
    const next = await getIncidentsReport(start, minute(12))
    expect(next.active).toBe(2)
    expect(next.items.find(row => row.id === id)?.closedBy).toBe('admin')
    expect(next.items.filter(row => row.metric === 'newErrorVisitors')).toHaveLength(1)
    expect(next.items.find(row => row.metric === 'errorPercent' && !row.closedAt)?.delivery).toBe('suppressed')
    expect(JSON.stringify(next)).not.toContain(admin)
    // A selected historical range only limits the opening count, never the
    // sample used for live values or the number of incidents still open.
    const beforeSamples = await getAlertsReport(start, minute(2))
    expect(beforeSamples.sampledAt).toBe(minute(11).toISOString())
    expect(beforeSamples.historicalAt).toBeNull()
    expect(beforeSamples.rules.find(row => row.metric === 'errorPercent')).toMatchObject({ incidents: 0, active: 1, value: 10 })
    const firstWindow = await getAlertsReport(minute(3), minute(9))
    expect(firstWindow.sampledAt).toBe(minute(11).toISOString())
    expect(firstWindow.historicalAt).toBe(minute(9).toISOString())
    expect(firstWindow.rules.find(row => row.metric === 'errorPercent')?.historicalValue).toBeNull()
    expect(firstWindow.rules.find(row => row.metric === 'errorPercent')).toMatchObject({ incidents: 1, active: 1, value: 10 })
    expect(firstWindow.rules.find(row => row.metric === 'newErrorVisitors')).toMatchObject({ incidents: 1, active: 0 })
    const allOpenings = await getAlertsReport(start, minute(11))
    expect(allOpenings.historicalAt).toBeUndefined()
    expect(allOpenings.rules.find(row => row.metric === 'errorPercent')).toMatchObject({ incidents: 2, active: 1 })
    expect((await post({ ...rule, enabled: false, telegram: false, revision: 1 })).status).toBe(200)
    expect((await getIncidentsReport(start, minute(12))).items.find(row => row.id !== id && row.metric === 'errorPercent')?.closedBy).toBe('disabled')
    await collect(1441)
    expect((await getIncidentsReport(start, minute(1442))).active).toBe(0)
    await db.update(users).set({ role: 'user' }).where(eq(users.id, admin))
    expect((await post({ ...rule, revision: 2 })).status).toBe(403)
    await pruneMonitoring(minute(1440 * 93))
    expect(await db.$count(monitoringSamples)).toBe(0)
  }
  finally {
    runtime.stop()
    await db.delete(telemetryEvents).where(inArray(telemetryEvents.guestId, guestIds))
    await db.delete(monitoringRules).where(eq(monitoringRules.updatedBy, admin))
    await db.delete(monitoringSamples).where(gte(monitoringSamples.sampledAt, start))
    await db.delete(monitoringIncidents).where(gte(monitoringIncidents.openedAt, start))
    await db.delete(users).where(eq(users.id, admin))
    await db.delete(llmModels).where(eq(llmModels.id, model))
    await db.delete(plans).where(eq(plans.id, plan.id))
    await pool.end()
  }
}, 15000)
