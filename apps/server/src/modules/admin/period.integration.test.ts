import type { Overview, Visitors } from '@injurka/trip-contract/admin'
import { expect, it, setSystemTime } from 'bun:test'
import { inArray } from 'drizzle-orm'

// Run separately against an empty, migrated PostgreSQL database.
it.skipIf(!process.env.ADMIN_TEST_DATABASE_URL)('keeps active visitors across midnight without borrowing yesterday’s counters', async () => {
  process.env.DATABASE_URL = process.env.ADMIN_TEST_DATABASE_URL!
  const { db, pool } = await import('db')
  expect(pool.options.connectionString).toBe(process.env.ADMIN_TEST_DATABASE_URL)
  const { telemetryEvents } = await import('db/schema')
  const { readReport } = await import('./reports')
  const guests = Array.from({ length: 7 }, () => crypto.randomUUID())
  const [before, both, expired, boundary, outside, future, apiOnly] = guests
  function page(guestId: string, timestamp: string) {
    return {
      guestId,
      sessionId: crypto.randomUUID(),
      occurredAt: new Date(timestamp),
      source: 'client' as const,
      operation: 'page.view',
      failed: false,
      platform: 'web',
      screen: 'trip-list',
    }
  }

  const today = '2024-03-01T00:00:00.000Z'
  const firstActive = '2024-02-29T23:57:00.000Z'
  const end = '2024-03-01T00:02:00.000Z'
  setSystemTime(new Date(end))
  try {
    await db.insert(telemetryEvents).values([
      page(before, firstActive),
      page(before, firstActive),
      page(before, firstActive),
      page(both, '2024-02-29T23:59:59.999Z'),
      page(both, today),
      page(expired, '2024-02-29T23:56:59.999Z'),
      page(boundary, '2024-02-01T00:00:00.000Z'),
      page(outside, '2024-01-31T23:59:59.999Z'),
      page(future, '2024-03-01T01:00:00.000Z'),
      { ...page(apiOnly, end), source: 'trpc', operation: 'trip.list', failed: true },
    ])
    const overview = await readReport({
      kind: 'overview',
      days: 1,
      compare: { from: '2023-12-31', to: '2023-12-31' },
    }) as Overview
    expect(overview.totals).toMatchObject({ active: 3, guests: 2, views: 1, requests: 1, errors: 1, sessions: 2 })
    expect(overview.insights).toMatchObject({
      start: today,
      end,
      telemetryCutoff: '2023-12-02T00:02:00.000Z',
      dau: 1,
      wau: 3,
      mau: 4,
    })

    const directory = { kind: 'visitors', days: 1, audience: 'all', search: '', page: 1, sort: 'views' } as const
    const active = await readReport({ ...directory, activeOnly: true }) as Visitors
    expect(active.items).toHaveLength(overview.totals.active)
    expect(active.items[0]).toMatchObject({ guestId: both, firstSeen: today, sessions: 1, views: 1, activeDays: 1 })
    expect(active.items.find(row => row.guestId === before)).toMatchObject({
      firstSeen: firstActive,
      lastSeen: firstActive,
      views: 0,
      sessions: 0,
      requests: 0,
      errors: 0,
      activeDays: 0,
      environment: { observedAt: firstActive, screen: 'trip-list' },
    })
    expect(active.items.find(row => row.guestId === apiOnly)).toMatchObject({ requests: 1, errors: 1, views: 0 })
    const todayOnly = await readReport(directory) as Visitors
    expect(todayOnly.items.map(row => row.guestId)).toEqual([both, apiOnly])
    const weekly = await readReport({ ...directory, days: 7, activeOnly: true }) as Visitors
    expect(weekly.items.map(row => row.guestId)).toEqual([before, both, apiOnly])
    expect(weekly.items[1]).toMatchObject({ firstSeen: '2024-02-29T23:59:59.999Z', sessions: 2, views: 2, activeDays: 2 })
  }
  finally {
    setSystemTime()
    await db.delete(telemetryEvents).where(inArray(telemetryEvents.guestId, guests))
    await pool.end()
  }
})
