import type { z } from 'zod'
import type { CreateReviewInputSchema, ReviewTripDaySchema } from '~/modules/destination-review/destination-review.schemas'
import { and, count, desc, eq, exists, inArray, isNotNull, or, sql } from 'drizzle-orm'
import { db } from '~/../db'
import { days, destinationReviewTrips, memories, tripGeoPlaces, tripImages, tripParticipants, trips, tripSections } from '~/../db/schema'
import { measureDbQuery } from '~/lib/db-monitoring'
import { createTRPCError } from '~/lib/trpc'

type Reader = Pick<typeof db, 'select'>
export type ReviewTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
export type ReviewTripLinks = NonNullable<z.infer<typeof CreateReviewInputSchema>['trips']>

function member(userId: string) {
  const participating = db.select({ id: tripParticipants.tripId })
    .from(tripParticipants)
    .where(eq(tripParticipants.userId, userId))
  return or(eq(trips.userId, userId), inArray(trips.id, participating))
}

// Never include share slugs, participants or trip content in a public profile.
const summary = {
  tripId: trips.id,
  title: trips.title,
  startDate: trips.startDate,
  endDate: trips.endDate,
  visibility: trips.visibility,
  hasGallery: sql<boolean>`${exists(db.select({ id: tripSections.id }).from(tripSections)
    .where(and(eq(tripSections.tripId, trips.id), eq(tripSections.type, 'memories'))))}`,
}

async function collectDays(client: Reader, ids: string[]) {
  const result = new Map<string, z.infer<typeof ReviewTripDaySchema>>()
  if (!ids.length)
    return result

  // Use the same calendar key as the gallery, including media outside the written itinerary.
  const mediaDate = sql<string>`to_char(${memories.timestamp}, 'YYYY-MM-DD')`
  const plan = await client.select({ tripId: days.tripId, date: days.date, title: days.title })
    .from(days)
    .where(and(inArray(days.tripId, ids), isNotNull(days.date)))
    .orderBy(days.date, days.id)
  const media = await client.select({ tripId: memories.tripId, date: mediaDate, mediaCount: count() })
    .from(memories)
    .innerJoin(tripImages, eq(tripImages.id, memories.imageId))
    .where(and(inArray(memories.tripId, ids), isNotNull(memories.timestamp), sql`trim(${tripImages.url}) <> ''`))
    .groupBy(memories.tripId, mediaDate)

  for (const { tripId, date, title } of plan) {
    if (date)
      result.set(`${tripId}:${date}`, { date, title, mediaCount: 0 })
  }
  for (const { tripId, date, mediaCount } of media) {
    const key = `${tripId}:${date}`
    result.set(key, { date, title: result.get(key)?.title ?? null, mediaCount })
  }
  return result
}

export const reviewTripRepository = {
  getOptions(userId: string, placeId: string) {
    return measureDbQuery('destinationReviewTrips', 'select', async () => {
      const matchesCity = sql<boolean>`${inArray(trips.id, db.select({ id: tripGeoPlaces.tripId })
        .from(tripGeoPlaces).where(eq(tripGeoPlaces.placeId, placeId)))}`

      return db.select({ ...summary, matchesCity }).from(trips).where(member(userId)).orderBy(desc(matchesCity), desc(trips.startDate), trips.id)
    })
  },

  getDays(tripId: string) {
    return measureDbQuery('destinationReviewTrips', 'select', async () => {
      const groups = await collectDays(db, [tripId])
      return [...groups.values()].sort((a, b) => a.date.localeCompare(b.date))
    })
  },

  async attach<T extends { id: string }>(client: Reader, reviews: T[], authorId: string, viewerId?: string) {
    const links = reviews.length
      ? await client.select({ ...summary, reviewId: destinationReviewTrips.reviewId, dates: destinationReviewTrips.dates })
          .from(destinationReviewTrips)
          .innerJoin(trips, eq(trips.id, destinationReviewTrips.tripId))
          .where(and(
            inArray(destinationReviewTrips.reviewId, reviews.map(review => review.id)),
            member(authorId),
            viewerId === authorId ? undefined : or(eq(trips.visibility, 'public'), viewerId ? member(viewerId) : undefined),
          ))
          .orderBy(desc(trips.startDate), trips.id)
      : []

    const byReview = new Map<string, Omit<typeof links[number], 'reviewId'>[]>()
    for (const { reviewId, ...link } of links) {
      const group = byReview.get(reviewId) ?? []
      group.push(link)
      byReview.set(reviewId, group)
    }

    return reviews.map(review => ({ ...review, trips: byReview.get(review.id) ?? [] }))
  },

  async replace(tx: ReviewTransaction, reviewId: string, userId: string, links: ReviewTripLinks) {
    if (links.length) {
      const allowed = await tx.select({ tripId: trips.id, hasGallery: summary.hasGallery, previous: destinationReviewTrips.dates })
        .from(trips)
        .leftJoin(destinationReviewTrips, and(eq(destinationReviewTrips.tripId, trips.id), eq(destinationReviewTrips.reviewId, reviewId)))
        .where(and(member(userId), inArray(trips.id, links.map(link => link.tripId))))
        .for('key share', { of: trips })
      if (allowed.length !== links.length)
        throw createTRPCError('FORBIDDEN', 'Выберите поездки, в которых вы участвуете.')

      // Removing the last photo must not block edits to other links.
      const previous = new Map(allowed.filter(trip => trip.hasGallery).map(trip => [trip.tripId, new Set(trip.previous)]))
      const pending = links.map(({ tripId, dates }) => ({
        tripId,
        dates: dates.filter(date => !previous.get(tripId)?.has(date)),
      })).filter(link => link.dates.length)
      const valid = await collectDays(tx, pending.map(link => link.tripId))
      for (const { tripId, dates } of pending) {
        if (!previous.has(tripId) || dates.some(date => !valid.has(`${tripId}:${date}`)))
          throw createTRPCError('BAD_REQUEST', 'Проверьте выбранные дни поездки. Список доступных дней изменился.')
      }
    }

    await tx.delete(destinationReviewTrips).where(eq(destinationReviewTrips.reviewId, reviewId))
    if (links.length) {
      await tx.insert(destinationReviewTrips).values(links.map(({ tripId, dates }) => ({
        reviewId,
        tripId,
        dates: [...dates].sort(),
      })))
    }
  },
}
