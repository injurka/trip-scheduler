import type { TelemetryEvent } from './recorder'
import { expect, it } from 'bun:test'
import { eq } from 'drizzle-orm'

// This test uses its own migrated PostgreSQL database and closes the pool after the run.
it.skipIf(!process.env.DIAGNOSTICS_TEST_DATABASE_URL)('compares releases and collapses out-of-order device snapshots without double counting retries', async () => {
  process.env.DATABASE_URL = process.env.DIAGNOSTICS_TEST_DATABASE_URL!
  const { db, pool } = await import('db')
  const { telemetryEvents } = await import('db/schema')
  const { recorder } = await import('./recorder')
  const { getSyncReport, getReleasesReport } = await import('../admin/diagnostics')
  const guestId = crypto.randomUUID()
  const deviceId = crypto.randomUUID()
  const now = Date.now()
  const start = new Date(now - 300000)
  const end = new Date(now + 60000)
  const lastSyncAt = new Date(now - 30000)
  const common = { source: 'client' as const, release: '1.0.1', guestId, sessionId: crypto.randomUUID(), failed: false }
  const error: TelemetryEvent = { ...common, operation: 'sync.error', clientEventId: crypto.randomUUID(), failed: true, deviceId, queueSize: 9, occurredAt: new Date(now - 60000) }

  try {
    recorder.enqueue([
      { ...common, operation: 'sync.queue', deviceId, queueSize: 4, dbVersion: 3, lastSyncAt },
      error,
      error,
      { ...common, operation: 'page.fcp', durationMs: 330 },
      { ...common, operation: 'page.cls', cls: 0.125 },
      { ...common, operation: 'page.inp', durationMs: 65 },
      { ...common, operation: 'app.ready', durationMs: 800, release: '1.0.2' },
      { ...common, operation: 'trip.list', source: 'trpc', durationMs: 30, release: '1.0.2' },
      { ...common, operation: 'tracking.correctActivities', source: 'trpc', status: 409, failed: true },
      { ...common, operation: 'offline.start', deviceId, occurredAt: new Date(now - 600000) },
      ...Array.from({ length: 101 }, () => ({ ...common, operation: 'sync.queue', deviceId: crypto.randomUUID(), queueSize: 1 })),
    ])
    await recorder.flush()
    const sync = await getSyncReport(start, end)
    expect(sync.totals).toMatchObject({ offline: 0, pending: 105, devices: 102, queuedDevices: 102, failures: 1, conflicts: 1, lastSyncAt: lastSyncAt.toISOString() })
    expect(sync.devices).toHaveLength(100)
    expect(sync.devices[0]).toMatchObject({ deviceId, guestId, queueSize: 4, dbVersion: 3, failures: 1, lastSyncAt: lastSyncAt.toISOString() })
    expect(sync.devices[1].lastSyncAt).toBeNull()
    const { releases } = await getReleasesReport(start, end)
    expect(releases.find(row => row.release === '1.0.1')).toMatchObject({ errors: 2, failedSessions: 1, sessions: 1, fcp: 330, cls: 0.125, inp: 65, readyP95: null })
    expect(releases.find(row => row.release === '1.0.2')).toMatchObject({ errors: 0, failedSessions: 0, readyP95: 800, apiP95: 30, readySamples: 1 })
    expect((await getSyncReport(new Date(now + 1000), end)).totals).toMatchObject({ offline: 0, devices: 0, pending: 0, lastSyncAt: null })
  }
  finally {
    await db.delete(telemetryEvents).where(eq(telemetryEvents.guestId, guestId))
    await pool.end()
  }
})
