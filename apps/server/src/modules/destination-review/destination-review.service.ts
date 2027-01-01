import type { z } from 'zod'
import type { CreateReviewInputSchema, GetUserReviewsInputSchema } from './destination-review.schemas'
import { db } from '~/../db'
import { createTRPCError } from '~/lib/trpc'
import { destinationReviewRepository } from '~/repositories/destination-review.repository'
import { geoRepository } from '~/repositories/geo.repository'
import { reviewTripRepository } from '~/repositories/review-trip.repository'
import { tripRepository } from '~/repositories/trip.repository'

async function canonicalizeSelectedCity<T extends { countryId?: string, geoPlaceId?: string | null, city?: string | null, type?: 'city' | 'country' }>(
  data: T,
  existingPlaceId?: string | null,
): Promise<T> {
  if (data.type === 'country')
    return { ...data, geoPlaceId: null, city: null }
  if (!data.geoPlaceId)
    return data

  const [place] = await geoRepository.getByIds({ ids: [data.geoPlaceId], locale: 'ru' })
  const [selectableId] = await geoRepository.getSelectableIds([data.geoPlaceId])
  if (!place || (!selectableId && place.id !== existingPlaceId) || (data.countryId && place.countryId !== data.countryId)) {
    throw createTRPCError('BAD_REQUEST', 'Выберите место из справочника для выбранной страны.')
  }

  return { ...data, geoPlaceId: place.id, city: place.name }
}

export const destinationReviewService = {
  async getCountries() {
    return await db.query.countries.findMany({
      orderBy: (c, { asc }) => [asc(c.name)],
    })
  },

  async getUserReviews(input: z.infer<typeof GetUserReviewsInputSchema>, viewerId?: string) {
    return destinationReviewRepository.getByUserId(input, viewerId)
  },

  getTripOptions(userId: string, geoPlaceId: string) {
    return reviewTripRepository.getOptions(userId, geoPlaceId)
  },

  async getTripDays(userId: string, tripId: string) {
    if (!await tripRepository.hasAccess(tripId, userId))
      throw createTRPCError('FORBIDDEN', 'Эта поездка недоступна.')

    return reviewTripRepository.getDays(tripId)
  },

  async getMapPoints(userId: string) {
    return await destinationReviewRepository.getMapPoints(userId)
  },

  async create(data: z.infer<typeof CreateReviewInputSchema>, userId: string) {
    if (data.type === 'city' && !data.geoPlaceId)
      throw createTRPCError('BAD_REQUEST', 'Выберите место из справочника.')

    const { trips, ...review } = await canonicalizeSelectedCity(data)
    if (trips?.length && review.type !== 'city')
      throw createTRPCError('BAD_REQUEST', 'Выберите город для привязки поездок.')

    const newReview = await destinationReviewRepository.create({ ...review, userId }, trips)

    if (!newReview) {
      throw createTRPCError('INTERNAL_SERVER_ERROR', 'Не удалось сохранить впечатление.')
    }
    return newReview
  },

  async update(id: string, data: Partial<z.infer<typeof CreateReviewInputSchema>>, userId: string) {
    const existing = await destinationReviewRepository.getByIdForUser(id, userId)
    if (!existing)
      throw createTRPCError('NOT_FOUND', 'Впечатление не найдено или у вас нет прав на его редактирование.')

    const targetType = data.type ?? existing.type
    if (targetType === 'city') {
      const targetPlaceId = data.geoPlaceId === undefined ? existing.geoPlaceId : data.geoPlaceId
      if (!targetPlaceId)
        throw createTRPCError('BAD_REQUEST', 'Выберите место из справочника.')

      if (data.geoPlaceId !== undefined || data.countryId !== undefined || data.type !== undefined) {
        data.geoPlaceId = targetPlaceId
        data.countryId = data.countryId ?? existing.countryId
      }
      else {
        delete data.city
      }
    }

    const { trips, ...review } = await canonicalizeSelectedCity(data, existing.geoPlaceId)
    if (trips?.length && targetType !== 'city')
      throw createTRPCError('BAD_REQUEST', 'Выберите город для привязки поездок.')

    // Older clients omit trips. Keep links only while the destination is unchanged.
    const changedCity = review.geoPlaceId !== undefined && review.geoPlaceId !== existing.geoPlaceId
    const updated = await destinationReviewRepository.update(id, review, userId, trips ?? (changedCity ? [] : undefined))
    if (!updated) {
      throw createTRPCError('NOT_FOUND', 'Впечатление не найдено или у вас нет прав на его редактирование.')
    }
    return updated
  },

  async delete(id: string, userId: string) {
    const deleted = await destinationReviewRepository.delete(id, userId)
    if (!deleted) {
      throw createTRPCError('NOT_FOUND', 'Впечатление не найдено или у вас нет прав на его удаление.')
    }
    return { success: true }
  },
}
