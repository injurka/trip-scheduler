import type { Events, SessionsReport, Visitors } from '@injurka/trip-contract/admin'
import { expect, it } from 'bun:test'
import { eq, inArray } from 'drizzle-orm'

it.skipIf(!process.env.ADMIN_TEST_DATABASE_URL)('keeps the last known network and ordered visits independent of the screen and session page', async () => {
  process.env.DATABASE_URL = process.env.ADMIN_TEST_DATABASE_URL!
  const { db, pool } = await import('db')
  expect(pool.options.connectionString).toBe(process.env.ADMIN_TEST_DATABASE_URL)
  const { telemetryEvents: events } = await import('db/schema')
  const { readReport } = await import('./reports')
  const id = crypto.randomUUID()
  const other = crypto.randomUUID()
  const sessionId = crypto.randomUUID()
  const nextSession = crypto.randomUUID()
  const unknown = crypto.randomUUID()
  const actor = { kind: 'guest' as const, id }
  const period = { range: { from: '2024-01-10', to: '2024-01-20' }, days: 30 } as const
  const query = { ...period, kind: 'sessions', actor, page: 1 } as const
  const stamp = (day: number) => new Date(Date.UTC(2024, 0, day, 9)).toISOString()
  function visit(day: number, geoCountryCode: string | null, geoCity: string | null, session: string | null = sessionId) {
    const time = new Date(stamp(day))
    return {
      createdAt: time,
      occurredAt: time,
      guestId: id,
      operation: 'trip.list',
      source: 'trpc' as const,
      failed: false,
      platform: 'web',
      sessionId: session,
      geoCountryCode,
      geoCity,
    }
  }
  try {
    await db.insert(events).values([
      visit(9, 'GB', 'London'),
      { ...visit(10, 'RU', 'Москва'), source: 'client', operation: 'page.view', screen: 'trip-list' },
      visit(11, 'RU', 'Москва'),
      visit(12, 'SG', 'Singapore'),
      visit(13, null, null),
      visit(14, 'SG', 'Singapore'),
      visit(15, 'MY', null, nextSession),
      visit(15, 'MY', 'Ipoh', nextSession),
      { ...visit(16, 'MY', 'Ipoh', nextSession), occurredAt: new Date(stamp(10)) },
      visit(17, 'RU', 'Москва', null),
      visit(18, null, null, unknown),
      { ...visit(19, 'FR', 'Paris'), guestId: other },
      { ...visit(21, 'GB', 'London'), occurredAt: new Date(stamp(18)) },
    ])
    const data = await readReport(query) as SessionsReport
    const latest = { countryCode: 'RU', city: 'Москва', observedAt: stamp(17) }
    expect(data.profile?.summary.environment).toMatchObject({ screen: 'trip-list', observedAt: stamp(10), geo: latest })
    const history = data.profile!.geography!
    expect(history.more).toBeFalse()
    expect(history.history.map(p => [p.countryCode, p.city, p.firstSeen, p.observedAt])).toEqual([
      ['RU', 'Москва', stamp(17), stamp(17)],
      ['MY', 'Ipoh', stamp(15), stamp(16)],
      ['MY', null, stamp(15), stamp(15)],
      ['SG', 'Singapore', stamp(12), stamp(14)],
      ['RU', 'Москва', stamp(10), stamp(11)],
    ])
    expect(history.history.every(p => p.center === null)).toBeTrue()
    const directory = await readReport({ ...period, kind: 'visitors', audience: 'guest', search: '', sort: 'recent', page: 1 }) as Visitors
    expect(directory.items.find(row => row.guestId === id)?.environment?.geo).toEqual(latest)
    const journal = await readReport({ ...period, kind: 'events', actor, errors: false }) as Events
    expect(journal.visitor?.environment?.geo).toEqual(latest)
    const all = await readReport({ ...query, actor: undefined }) as SessionsReport
    expect(all.items.find(item => item.actor.id === other)?.geo?.city).toBe('Paris')
    for (const list of [data.items, journal.sessions, all.items.filter(item => item.actor.id === id)]) {
      expect(list.find(row => row.id === sessionId)?.geo).toEqual({ countryCode: 'SG', city: 'Singapore', observedAt: stamp(14) })
      expect(list.find(row => row.id === nextSession)?.geo).toEqual({ countryCode: 'MY', city: 'Ipoh', observedAt: stamp(16) })
      expect(list.find(row => row.id === unknown)?.geo).toBeNull()
    }
    const filtered = await readReport({ ...query, sessionId, errors: true }) as SessionsReport
    expect(filtered.items[0].geo?.city).toBe('Singapore')
    expect(filtered.timeline).toHaveLength(0)
    const empty = await readReport({ ...query, range: { from: '2024-01-18', to: '2024-01-18' } }) as SessionsReport
    expect(empty.profile?.geography).toBeUndefined()
    expect(empty.profile?.summary.environment?.geo).toBeNull()
    await db.delete(events).where(eq(events.guestId, id))
    await db.insert(events).values(Array.from({ length: 205 }, (_, i) =>
      visit(12, 'MY', i % 2 ? 'Ipoh' : 'Kuala Lumpur', crypto.randomUUID())))
    const busy = await readReport({ ...query, page: 2 }) as SessionsReport
    expect(busy.profile?.geography?.history).toHaveLength(200)
    expect(busy.profile?.geography?.more).toBeTrue()
    expect(busy.profile?.geography?.history[0].city).toBe('Kuala Lumpur')
    expect(busy.items.every(row => !!row.geo)).toBeTrue()
  }
  finally {
    await db.delete(events).where(inArray(events.guestId, [id, other]))
    await pool.end()
  }
})
