import type { SQL } from 'drizzle-orm'
import type { z } from 'zod'
import type { ReviewTransaction, ReviewTripLinks } from './review-trip.repository'
import type { GetUserReviewsInputSchema } from '~/modules/destination-review/destination-review.schemas'
import { and, desc, eq, sql } from 'drizzle-orm'
import { v4 as uuidv4 } from 'uuid'
import { db } from '~/../db'
import { destinationReviews } from '~/../db/schema'
import { measureDbQuery } from '~/lib/db-monitoring'
import { reviewTripRepository } from './review-trip.repository'

type ReviewInput = Omit<typeof destinationReviews.$inferInsert, 'id' | 'createdAt' | 'updatedAt'>

async function savedReview(tx: ReviewTransaction, id: string, userId: string, trips?: ReviewTripLinks) {
  if (trips)
    await reviewTripRepository.replace(tx, id, userId, trips)

  const review = await tx.query.destinationReviews.findFirst({
    where: eq(destinationReviews.id, id),
    with: { country: true, geoPlace: true },
  })
  if (!review)
    return null
  const [result] = await reviewTripRepository.attach(tx, [review], userId, userId)
  return result
}

export const destinationReviewRepository = {
  async getByIdForUser(id: string, userId: string) {
    return measureDbQuery('destinationReviews', 'select', async () => {
      return db.query.destinationReviews.findFirst({
        where: and(eq(destinationReviews.id, id), eq(destinationReviews.userId, userId)),
      })
    })
  },

  async getByUserId(input: z.infer<typeof GetUserReviewsInputSchema>, viewerId?: string) {
    return measureDbQuery('destinationReviews', 'select', async () => {
      const { userId, type, limit, page, countryId, geoPlaceId, sortBy, sortOrder, selectedMetrics } = input
      const offset = (page - 1) * limit
      const conditions: SQL[] = [eq(destinationReviews.userId, userId)]

      if (type)
        conditions.push(eq(destinationReviews.type, type))
      if (countryId)
        conditions.push(eq(destinationReviews.countryId, countryId))
      if (geoPlaceId)
        conditions.push(eq(destinationReviews.geoPlaceId, geoPlaceId))

      // Определение логики сортировки
      let sortExpr
      if (sortBy === 'createdAt') {
        sortExpr = destinationReviews.createdAt
      }
      else if (sortBy === 'rating') {
        // Динамическое вычисление среднего рейтинга из JSONB с учетом выбранных метрик
        if (selectedMetrics && selectedMetrics.length > 0) {
          // Формируем безопасный массив параметров для SQL ANY(...)
          const metricsList = sql.join(selectedMetrics.map(m => sql`${m}`), sql`, `)
          sortExpr = sql`(SELECT avg(value::numeric) FROM jsonb_each_text(${destinationReviews.metrics}) WHERE key = ANY(ARRAY[${metricsList}]::text[]))`
        }
        else {
          // Если метрики не выбраны (что редко, но возможно) — считаем по всем не-комментариям
          sortExpr = sql`(SELECT avg(value::numeric) FROM jsonb_each_text(${destinationReviews.metrics}) WHERE key NOT LIKE '%_comment')`
        }
      }
      else {
        // Сортировка по конкретной одиночной метрике (из JSONB)
        sortExpr = sql`(${destinationReviews.metrics}->>${sortBy})::numeric`
      }

      const orderDirection = sortOrder === 'asc'
        ? sql`${sortExpr} asc nulls last`
        : sql`${sortExpr} desc nulls last`

      const items = await db.query.destinationReviews.findMany({
        where: and(...conditions),
        with: {
          country: true,
          geoPlace: true,
        },
        orderBy: [orderDirection, desc(destinationReviews.createdAt)],
        limit,
        offset,
      })

      const [totalResult] = await db
        .select({ count: sql<number>`count(*)` })
        .from(destinationReviews)
        .where(and(...conditions))

      return { items: await reviewTripRepository.attach(db, items, userId, viewerId), total: Number(totalResult.count) }
    })
  },

  async getMapPoints(userId: string) {
    return measureDbQuery('destinationReviews', 'select', async () => {
      return await db.query.destinationReviews.findMany({
        where: and(
          eq(destinationReviews.userId, userId),
          sql`${destinationReviews.latitude} IS NOT NULL`,
          sql`${destinationReviews.longitude} IS NOT NULL`,
        ),
        columns: {
          id: true,
          type: true,
          city: true,
          latitude: true,
          longitude: true,
        },
        with: {
          country: {
            columns: {
              name: true,
            },
          },
        },
      })
    })
  },

  async create(data: ReviewInput, trips?: ReviewTripLinks) {
    return measureDbQuery('destinationReviews', 'transaction', () => db.transaction(async (tx) => {
      const id = uuidv4()
      await tx.insert(destinationReviews).values({ id, ...data })
      return savedReview(tx, id, data.userId, trips)
    }))
  },

  async update(id: string, data: Partial<ReviewInput>, userId: string, trips?: ReviewTripLinks) {
    return measureDbQuery('destinationReviews', 'transaction', () => db.transaction(async (tx) => {
      const [updated] = await tx.update(destinationReviews)
        .set({ ...data, updatedAt: new Date() })
        .where(and(eq(destinationReviews.id, id), eq(destinationReviews.userId, userId)))
        .returning({ id: destinationReviews.id })

      return updated ? savedReview(tx, id, userId, trips) : null
    }))
  },

  async delete(id: string, userId: string) {
    return measureDbQuery('destinationReviews', 'delete', async () => {
      const [deleted] = await db.delete(destinationReviews)
        .where(and(eq(destinationReviews.id, id), eq(destinationReviews.userId, userId)))
        .returning()
      return deleted
    })
  },
}
