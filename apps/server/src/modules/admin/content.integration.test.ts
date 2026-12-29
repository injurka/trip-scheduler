import type { ContentQuery } from '@injurka/trip-contract/admin'
import { pageSize } from '@injurka/trip-contract/admin'
import { expect, it } from 'bun:test'
import { eq, TransactionRollbackError } from 'drizzle-orm'

// Use one isolated transaction on a migrated test database, including all fixtures.
it.skipIf(!process.env.ADMIN_TEST_DATABASE_URL)('attributes content views to current objects and ranks only valid trip sections and days', async () => {
  process.env.DATABASE_URL = process.env.ADMIN_TEST_DATABASE_URL!
  const { db, pool } = await import('db')
  expect(pool.options.connectionString).toBe(process.env.ADMIN_TEST_DATABASE_URL)
  const { activities, comments, days, plans, posts, telemetryEvents: events, tripParticipants, trips, users } = await import('db/schema')
  const { getContent } = await import('./content')
  const uuid = () => crypto.randomUUID()
  const owner = uuid()
  const reader = uuid()
  const another = uuid()
  const start = new Date('2026-03-01T00:00:00.000Z')
  const end = new Date('2026-03-01T23:59:59.999Z')
  const middle = new Date('2026-03-01T12:00:00.000Z')
  const zero = { views: 0, users: 0, guests: 0, lastSeen: null }
  const guest = { userId: null, guestId: reader }
  const lastSession = uuid()

  function view(screen: string, contentId: string): typeof events.$inferInsert {
    return {
      source: 'client',
      operation: 'content.view',
      contentId,
      screen,
      userId: reader,
      sessionId: uuid(),
      occurredAt: middle,
      createdAt: new Date('2026-03-02T00:00:00.000Z'),
      failed: false,
      deviceId: uuid(),
      stack: 'js:1:2',
    }
  }

  try {
    await db.transaction(async (tx) => {
      const [plan] = await tx.insert(plans).values({ name: uuid() }).returning({ id: plans.id })
      await tx.insert(users).values([
        { id: owner, name: 'Автор', planId: plan.id },
        { id: reader, name: 'Читатель', planId: plan.id, email: `${reader}@example.invalid` },
        { id: another, name: 'Сосед', planId: plan.id },
      ])
      const read = (tab: ContentQuery['tab'], options: Partial<ContentQuery> = {}) =>
        getContent(tx, owner, { tab, scope: 'others', page: 1, ...options }, start, end)

      expect(await read('profile')).toMatchObject({ owner: { id: owner, name: 'Автор' }, totals: zero, viewers: [] })
      expect(await getContent(tx, uuid(), { tab: 'profile', scope: 'all', page: 1 }, start, end)).toMatchObject({ owner: null, totals: zero })
      const profile = view('user-profile', owner)
      await tx.insert(events).values([
        { ...profile, occurredAt: end },
        { ...profile, occurredAt: end, sessionId: lastSession },
        { ...profile, occurredAt: start, sessionId: uuid() },
        { ...profile, userId: owner },
        { ...profile, ...guest },
        { ...profile, userId: null, guestId: owner },
        { ...profile, userId: null },
        { ...profile, source: 'http' },
        { ...profile, operation: 'page.view' },
        { ...profile, screen: 'trip-info' },
        { ...profile, failed: true },
        { ...profile, dayId: uuid() },
        { ...profile, occurredAt: new Date(start.getTime() - 1) },
        { ...profile, occurredAt: new Date(end.getTime() + 1) },
      ])
      const visitors = await read('profile')
      expect(visitors.totals).toEqual({ views: 5, users: 1, guests: 2, lastSeen: end.toISOString() })
      expect(visitors.viewers).toHaveLength(3)
      expect(visitors.viewers[0]).toEqual({
        actor: { kind: 'user', id: reader },
        name: 'Читатель',
        views: 3,
        firstSeen: start.toISOString(),
        lastSeen: end.toISOString(),
        sessionId: lastSession,
      })
      expect(visitors.viewers[1]).toMatchObject({ actor: { kind: 'guest', id: owner }, name: null })
      expect((await read('profile', { scope: 'owner' })).totals).toMatchObject({ views: 1, users: 1, guests: 0 })
      expect((await read('profile', { scope: 'all' })).totals).toMatchObject({ views: 6, users: 2, guests: 2 })

      const trip = uuid()
      const hidden = uuid()
      const unseen = uuid()
      const foreign = uuid()
      const tripBase = { userId: owner, startDate: '2025-01-01', endDate: '2025-04-15', createdAt: new Date('2025-01-01') }
      await tx.insert(trips).values([
        { ...tripBase, id: trip, visibility: 'public', title: 'План', description: 'private description' },
        { ...tripBase, id: hidden, title: 'private title' },
        { ...tripBase, id: unseen, title: 'private unseen' },
        { ...tripBase, id: foreign, userId: another, title: 'foreign title', visibility: 'public' },
      ])
      await tx.insert(tripParticipants).values([owner, reader, another].map(userId => ({ tripId: trip, userId })))
      const firstDay = uuid()
      const secondDay = uuid()
      const privateDays = Array.from({ length: 101 }, (_, index) => ({
        id: uuid(),
        title: 'private day',
        tripId: hidden,
        date: new Date(Date.UTC(2025, 0, 1 + index)).toISOString().slice(0, 10),
      }))
      await tx.insert(days).values([
        { id: secondDay, title: 'Два', date: '2025-01-02', tripId: trip },
        { id: firstDay, title: 'Один', date: '2025-01-01', tripId: trip },
        ...privateDays,
      ])
      await tx.insert(activities).values(['10:00', '10:30'].map(startTime => ({
        id: uuid(),
        title: 'private activity',
        dayId: secondDay,
        startTime,
        endTime: '11:00',
      })))
      const opened = view('trip-info', trip)
      const section = { ...opened, operation: 'content.section', screen: 'day', dayId: secondDay }
      await tx.insert(events).values([
        opened,
        { ...opened, ...guest },
        { ...opened, userId: owner },
        { ...opened, contentId: hidden },
        { ...opened, contentId: foreign },
        { ...opened, contentId: unseen, operation: 'trip.section' },
        { ...opened, contentId: unseen, screen: 'post-details' },
        section,
        { ...section, ...guest },
        { ...section, userId: owner },
        { ...section, dayId: privateDays[0].id },
        { ...section, dayId: null },
        { ...section, dayId: uuid() },
        { ...section, screen: 'invalid', dayId: null },
        { ...section, screen: 'map' },
        { ...section, screen: 'map', dayId: null },
        { ...section, screen: 'memories', dayId: null },
        { ...section, contentId: hidden, dayId: privateDays[100].id },
      ])
      const list = await read('trips')
      expect(list.count).toBe(3)
      expect(list.totals).toMatchObject({ views: 3, users: 1, guests: 1 })
      expect(list.items.map(row => row.id)).toEqual([trip, hidden, unseen])
      expect(list.items[0]).toMatchObject({ kind: 'trip', title: 'План', days: 2, activities: 2, participants: 2, views: 2 })
      expect(list.items[2]).toMatchObject({ title: '', ...zero })
      expect(JSON.stringify(list)).not.toContain('private ')
      const detail = await read('trips', { id: trip })
      expect(detail.selected).toEqual(list.items[0])
      expect(detail.totals).toMatchObject({ views: 2, users: 1, guests: 1 })
      expect(detail.viewers).toHaveLength(2)
      expect(detail.popularity?.sections.map(row => [row.screen, row.views])).toEqual([['day', 2], ['map', 1], ['memories', 1]])
      expect(detail.popularity?.days).toMatchObject([
        { id: secondDay, number: 2, tripViewers: 2, activities: 2, title: 'Два', date: '2025-01-02', views: 2, users: 1, guests: 1 },
        { id: firstDay, number: 1, activities: 0, ...zero },
      ])
      const self = await read('trips', { id: trip, scope: 'owner' })
      expect(self.popularity?.sections).toMatchObject([{ screen: 'day', views: 1 }])
      const privateTrip = await read('trips', { id: hidden })
      expect(privateTrip.popularity?.days).toHaveLength(100)
      expect(privateTrip.popularity?.moreDays).toBeTrue()
      expect(privateTrip.popularity?.days[0]).toMatchObject({ number: 101, date: null, title: '', views: 1 })
      expect(JSON.stringify(privateTrip)).not.toContain('private ')
      await tx.insert(events).values([
        ...privateDays.slice(0, 100).flatMap(day => Array.from({ length: 3 }, () => ({ ...section, contentId: hidden, dayId: day.id }))),
        { ...section, ...guest, contentId: hidden, dayId: privateDays[100].id },
      ])
      const popular = (await read('trips', { id: hidden })).popularity!
      expect(popular.days.some(day => day.number === 101)).toBeFalse()
      expect(popular.daysByVisitors?.[0]).toMatchObject({ number: 101, tripViewers: 1, users: 1, guests: 1, title: '', date: null })
      expect(await read('trips', { id: foreign })).toMatchObject({ totals: zero, viewers: [], items: [] })
      expect(await read('trips', { id: foreign })).not.toHaveProperty('selected')
      await tx.delete(trips).where(eq(trips.id, trip))
      expect(await read('trips', { id: trip })).not.toHaveProperty('popularity')
      expect((await read('trips')).totals.views).toBe(1)

      const post = uuid()
      const draft = uuid()
      const planned = uuid()
      const otherPost = uuid()
      await tx.insert(posts).values([
        { id: post, userId: owner, title: 'Статья', status: 'completed', likesCount: 8, savesCount: 3, viewsCount: 999 },
        { id: draft, userId: owner, title: 'private draft' },
        { id: planned, userId: owner, title: 'private planned', status: 'planned' },
        { id: otherPost, userId: another, title: 'foreign post', status: 'completed' },
        ...Array.from({ length: pageSize - 1 }, () => ({ userId: owner, title: 'private title' })),
      ])
      await tx.insert(comments).values((['post', 'post', 'trip'] as const).map(parentType => ({
        parentType,
        parentId: post,
        userId: reader,
        text: 'private comment',
      })))
      const article = view('post-details', post)
      await tx.insert(events).values([
        article,
        { ...article, contentId: otherPost },
        { ...article, contentId: draft, userId: owner },
        ...Array.from({ length: pageSize }, () => ({ ...article, userId: null, guestId: uuid() })),
      ])
      const catalog = await read('posts')
      const next = await read('posts', { page: 2 })
      expect(catalog.count).toBe(pageSize + 2)
      expect(catalog.more).toBeTrue()
      expect(next.more).toBeFalse()
      expect(next.items).toHaveLength(2)
      expect(new Set([...catalog.items, ...next.items].map(row => row.id)).size).toBe(pageSize + 2)
      expect(catalog.totals).toEqual(next.totals)
      expect(catalog.items[0]).toMatchObject({ kind: 'post', id: post, title: 'Статья', views: pageSize + 1, likes: 8, saves: 3, comments: 2 })
      const postPage = await read('posts', { id: post })
      const secondPage = await read('posts', { id: post, page: 2 })
      expect(postPage.more).toBeTrue()
      expect(postPage.viewers).toHaveLength(pageSize)
      expect(secondPage.more).toBeFalse()
      expect(secondPage.selected).toEqual(postPage.selected)
      expect(secondPage.viewers).toHaveLength(1)
      expect(secondPage.viewers[0].actor.id).toBe(reader)
      expect(JSON.stringify(postPage)).not.toContain('private ')
      expect((await read('posts', { id: draft, scope: 'owner' })).selected).toMatchObject({ title: '', views: 1 })
      expect((await read('posts', { id: planned })).selected).toMatchObject({ title: '', ...zero })
      expect(await read('posts', { id: otherPost })).not.toHaveProperty('selected')
      tx.rollback()
    }, { isolationLevel: 'repeatable read' })
  }
  catch (error) {
    if (!(error instanceof TransactionRollbackError))
      throw error
  }
  finally {
    await pool.end()
  }
}, 15_000)
