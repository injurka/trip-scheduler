import { expect, it } from 'bun:test'
import { and, eq, inArray } from 'drizzle-orm'
import { Context } from 'hono'
import { UpdateReviewInputSchema } from './destination-review.schemas'

it('rejects invalid dates, duplicate days and duplicate trips', () => {
  const id = crypto.randomUUID()
  const tripId = crypto.randomUUID()
  const link = { tripId, dates: ['2026-02-14'] }
  for (const trips of [[{ tripId, dates: ['2026-02-30'] }], [{ tripId, dates: [...link.dates, ...link.dates] }], [link, link]]) {
    expect(UpdateReviewInputSchema.safeParse({ id, trips }).success).toBeFalse()
  }
})

// Use an isolated, migrated database. No data is read from the developer's normal database.
it.skipIf(!process.env.REVIEW_TEST_DATABASE_URL)('keeps trip links atomic, private and aligned with gallery calendar days', async () => {
  process.env.DATABASE_URL = process.env.REVIEW_TEST_DATABASE_URL!
  const { db, pool } = await import('../../../db')
  const { plans, users, countries, geoCatalogCountries, geoCatalogVersions, geoPlaces, trips, days, memories, tripImages, tripGeoPlaces, tripParticipants, tripSections, destinationReviews, destinationReviewTrips } = await import('../../../db/schema')
  const { destinationReviewRouter } = await import('./destination-review.router')
  const id = () => crypto.randomUUID()
  const [owner, friend, stranger, tripId, shared, other, city, countryId, version] = Array.from({ length: 9 }, id)
  const [plan] = await db.insert(plans).values({ name: version }).returning()

  try {
    await db.insert(users).values([owner, friend, stranger].map(userId => ({ id: userId, planId: plan.id })))
    const author = await db.query.users.findFirst({ where: eq(users.id, owner), with: { plan: true } })
    const companion = await db.query.users.findFirst({ where: eq(users.id, friend), with: { plan: true } })
    const c = new Context(new Request('https://localhost/'))
    const client = destinationReviewRouter.createCaller({ db, c, user: author })
    const participant = destinationReviewRouter.createCaller({ db, c, user: companion })
    const guest = destinationReviewRouter.createCaller({ db, c, user: null })

    await db.insert(countries).values({ id: countryId, name: 'Taiwan' })
    await db.insert(geoCatalogVersions).values({ id: version, checksum: version, manifest: {}, state: 'ready', importerVersion: '1', downloadedAt: new Date(), publishedAt: new Date() })
    await db.insert(geoCatalogCountries).values({ code: countryId, sourceName: 'Taiwan', asciiName: 'Taiwan', geonamesId: version, legacyCountryId: countryId })
    await db.insert(geoPlaces).values({ id: city, sourceId: city, countryCode: countryId, catalogVersion: version, featureCode: 'PPL', primaryName: 'Tainan', asciiName: 'Tainan', latitude: 23, longitude: 120 })
    const range = { startDate: '2026-03-01', endDate: '2026-03-12' }
    await db.insert(trips).values([
      { ...range, id: tripId, userId: owner, title: 'Public', visibility: 'public' },
      { ...range, id: shared, userId: friend, title: 'Secret', shareSlug: `secret-${id()}` },
      { ...range, id: other, userId: stranger, title: 'Not mine', visibility: 'public' },
    ])
    await db.insert(tripSections).values([tripId, shared].map(tripId => ({ tripId, type: 'memories' as const, title: 'Gallery' })))
    await db.insert(tripParticipants).values({ tripId: shared, userId: owner })
    await db.insert(tripGeoPlaces).values({ tripId: shared, placeId: city, position: 0 })
    await db.insert(days).values({ id: id(), tripId, date: '2026-03-01', title: 'Walk' })
    const [image] = await db.insert(tripImages).values({ tripId, placement: 'memories', originalName: 'a.jpg', url: 'a.jpg' }).returning()
    await db.insert(memories).values([
      { tripId, imageId: image.id, timestamp: new Date('2026-03-02T23:59:59Z') },
      { tripId, imageId: image.id, timestamp: null },
      { tripId, comment: 'Note', timestamp: new Date('2026-03-03T00:00:00Z') },
    ])

    const options = await client.getTripOptions({ geoPlaceId: city })
    expect(options.map(trip => [trip.tripId, trip.matchesCity])).toEqual([[shared, true], [tripId, false]])
    expect(options[0]).not.toHaveProperty('shareSlug')
    expect(await client.getTripDays({ tripId })).toEqual([
      { date: '2026-03-01', title: 'Walk', mediaCount: 0 },
      { date: '2026-03-02', title: null, mediaCount: 1 },
    ])
    await expect(client.getTripDays({ tripId: other })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(guest.getTripOptions({ geoPlaceId: city })).rejects.toMatchObject({ code: 'UNAUTHORIZED' })

    const dates = ['2026-03-01', '2026-03-02']
    const links = [{ tripId, dates: [...dates].reverse() }, { tripId: shared, dates: [] }]
    const input = { countryId, type: 'city' as const, geoPlaceId: city, latitude: 23, longitude: 120, coverUrl: null, metrics: {}, content: 'Original', trips: links }
    await expect(client.create({ ...input, type: 'country' })).rejects.toMatchObject({ code: 'BAD_REQUEST' })
    await expect(client.create({ ...input, trips: [{ tripId: other, dates: [] }] })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const review = await client.create(input)
    expect(review.trips).toHaveLength(2)
    const exported = await db.query.destinationReviews.findFirst({
      where: eq(destinationReviews.id, review.id),
      with: { tripLinks: { columns: { tripId: true, dates: true } } },
    })
    expect(exported?.tripLinks).toContainEqual({ tripId, dates })
    const list = { userId: owner }
    expect((await participant.getUserReviews(list)).items[0].trips).toHaveLength(2)
    const visible = await guest.getUserReviews(list)
    expect(visible.total).toBe(1)
    expect(visible.items[0].trips).toMatchObject([{ tripId, dates }])
    expect(JSON.stringify(visible)).not.toContain(shared)
    await expect(client.update({ id: review.id, content: 'Invalid', trips: [{ tripId: shared, dates }] })).rejects.toMatchObject({ code: 'BAD_REQUEST' })
    expect((await client.getUserReviews(list)).items[0].content).toBe('Original')
    expect((await client.update({ id: review.id, content: 'Updated' })).trips).toHaveLength(2)
    expect((await client.update({ id: review.id, type: 'country' })).trips).toEqual([])
    await client.update({ id: review.id, ...input })

    await db.delete(memories).where(eq(memories.tripId, tripId))
    const retained = await client.update({ id: review.id, trips: [{ tripId, dates: [dates[1]] }, links[1]] })
    expect(retained.trips.find(trip => trip.tripId === tripId)?.dates).toEqual([dates[1]])

    await db.update(trips).set({ visibility: 'private' }).where(eq(trips.id, tripId))
    expect((await guest.getUserReviews(list)).items[0].trips).toEqual([])
    await db.delete(tripParticipants).where(and(eq(tripParticipants.userId, owner), eq(tripParticipants.tripId, shared)))
    expect((await client.getUserReviews(list)).items[0].trips).toMatchObject([{ tripId }])
    expect((await client.update({ id: review.id, trips: [] })).trips).toEqual([])
    await expect(client.update({ id: review.id, trips: [links[0]] })).rejects.toMatchObject({ code: 'BAD_REQUEST' })
    await client.update({ id: review.id, trips: [{ tripId, dates: [dates[0]] }] })
    await db.delete(trips).where(eq(trips.id, tripId))
    expect(await db.select().from(destinationReviewTrips).where(eq(destinationReviewTrips.reviewId, review.id))).toEqual([])
  }
  finally {
    await db.delete(users).where(inArray(users.id, [owner, friend, stranger]))
    await db.delete(geoPlaces).where(eq(geoPlaces.id, city))
    await db.delete(geoCatalogCountries).where(eq(geoCatalogCountries.code, countryId))
    await db.delete(geoCatalogVersions).where(eq(geoCatalogVersions.id, version))
    await db.delete(countries).where(eq(countries.id, countryId))
    await db.delete(plans).where(eq(plans.id, plan.id))
    await pool.end()
  }
})
