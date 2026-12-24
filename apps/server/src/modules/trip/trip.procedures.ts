import type { Context } from 'hono'
import { TripStatisticsSchema } from '@injurka/trip-contract/statistics'
import z from 'zod'
import { protectedProcedure, publicProcedure } from '~/lib/trpc'
import { tripRepository } from '~/repositories/trip.repository'
import { imageService } from '../image/image.service'
import { editableTripTrack, tripTrackAccess } from '../tracking/trip-track-access'
import { tripStatisticsService } from './trip-statistics.service'
import {
  AddParticipantInputSchema,
  CheckShareSlugAvailabilityInputSchema,
  CreateTripInputSchema,
  CreateTripShareLinkInputSchema,
  GenerateWeatherInputSchema,
  GenerateWeatherOutputSchema,
  GetTripByIdInputSchema,
  GetTripByShareSlugInputSchema,
  ListTripsByUserInputSchema,
  ListTripsInputSchema,
  TripSchema,
  TripWithDaysSchema,
  UpdateTripInputSchema,
} from './trip.schemas'
import { tripService } from './trip.service'

function extractShareSlug(inputShareSlug?: string, c?: Context): string | undefined {
  if (inputShareSlug)
    return inputShareSlug

  const headerSlug = c?.req?.header('x-share-slug') || c?.req?.query('shareSlug')
  if (headerSlug)
    return headerSlug

  const referer = c?.req?.header('referer')
  if (referer) {
    const match = referer.match(/\/trip\/([^/?#]+)/)
    if (match?.[1])
      return decodeURIComponent(match[1])
  }

  return undefined
}

export const tripProcedures = {
  sectionSummary: publicProcedure
    .input(z.object({ tripId: z.string().uuid(), shareSlug: z.string().optional() }))
    .query(async ({ input, ctx }) => {
      const { tripId } = input
      await tripService.getById(tripId, ctx.user, extractShareSlug(input.shareSlug, ctx.c))
      const [summary, docs] = await Promise.all([
        tripRepository.sectionSummary(tripId),
        imageService.listDocuments(tripId, ctx.user?.id, ctx.user?.role),
      ])
      const tickets = docs.filter(doc => doc.metadata.category === 'tickets').length
      return {
        ...summary,
        documents: { value: docs.length, detail: tickets ? `Билеты · ${tickets}` : docs[0]?.metadata.title || docs[0]?.originalName || 'Пока нет документов' },
      }
    }),
  getStatistics: publicProcedure
    .input(z.object({ tripId: z.string().uuid(), shareSlug: z.string().optional() }))
    .output(TripStatisticsSchema.nullable())
    .query(async ({ input, ctx }) => {
      await tripTrackAccess(input.tripId, ctx.user, extractShareSlug(input.shareSlug, ctx.c))
      return tripStatisticsService.get(input.tripId)
    }),
  refreshStatistics: protectedProcedure
    .input(z.object({ tripId: z.string().uuid() }))
    .output(TripStatisticsSchema)
    .mutation(async ({ input, ctx }) => {
      await editableTripTrack(input.tripId, ctx.user)
      return tripStatisticsService.refresh(input.tripId)
    }),
  list: publicProcedure
    .meta({
      openapi: {
        method: 'GET',
        path: '/trips',
        tags: ['Trips'],
        summary: 'Получить список путешествий (фильтрация, поиск)',
      },
    })
    .input(ListTripsInputSchema)
    .output(z.array(TripSchema))
    .query(async ({ input, ctx }) => {
      return tripService.getAll(input, ctx.user?.id)
    }),

  listByUser: publicProcedure
    .meta({
      openapi: {
        method: 'GET',
        path: '/trips/user',
        tags: ['Trips'],
        summary: 'Получить список путешествий конкретного пользователя',
      },
    })
    .input(ListTripsByUserInputSchema)
    .output(z.array(TripSchema))
    .query(async ({ input }) => {
      return tripService.listByUser(input.userId, input.limit)
    }),

  getUniqueTags: publicProcedure
    .meta({
      openapi: {
        method: 'GET',
        path: '/trips/tags',
        tags: ['Trips'],
        summary: 'Получить список всех уникальных тегов',
      },
    })
    .input(z.object({ query: z.string().optional() }))
    .output(z.array(z.string()))
    .query(async ({ input }) => {
      return tripService.getUniqueTags(input.query)
    }),

  getById: publicProcedure
    .meta({
      openapi: {
        method: 'GET',
        path: '/trips/{tripId}',
        tags: ['Trips'],
        summary: 'Получить путешествие по ID',
      },
    })
    .input(GetTripByIdInputSchema.extend({ shareSlug: z.string().optional() }))
    .output(TripSchema)
    .query(async ({ input, ctx }) => {
      const shareSlug = extractShareSlug(input.shareSlug, ctx.c)
      return tripService.getById(input.tripId, ctx.user, shareSlug)
    }),

  getByIdWithDays: publicProcedure
    .meta({
      openapi: {
        method: 'GET',
        path: '/trips/{tripId}/details',
        tags: ['Trips'],
        summary: 'Получить полное путешествие с днями и активностями',
      },
    })
    .input(GetTripByIdInputSchema.extend({ shareSlug: z.string().optional() }))
    .output(TripWithDaysSchema)
    .query(async ({ input, ctx }) => {
      const shareSlug = extractShareSlug(input.shareSlug, ctx.c)
      return tripService.getByIdWithDays(input.tripId, ctx.user, shareSlug)
    }),

  getByShareSlug: publicProcedure
    .input(GetTripByShareSlugInputSchema)
    .output(TripWithDaysSchema)
    .query(async ({ input }) => {
      return tripService.getByShareSlug(input.slug)
    }),

  getOrCreateShareSlug: protectedProcedure
    .input(CreateTripShareLinkInputSchema)
    .output(z.string())
    .mutation(async ({ input, ctx }) => {
      return tripService.getOrCreateShareSlug(input.tripId, ctx.user.id, ctx.user.role)
    }),

  checkShareSlugAvailability: protectedProcedure
    .input(CheckShareSlugAvailabilityInputSchema)
    .output(z.boolean())
    .query(async ({ input, ctx }) => {
      return tripService.checkShareSlugAvailability(input.tripId, input.slug, ctx.user.id, ctx.user.role)
    }),

  create: protectedProcedure
    .meta({
      openapi: {
        method: 'POST',
        path: '/trips',
        tags: ['Trips'],
        summary: 'Создать новое путешествие',
        protect: true,
      },
    })
    .input(CreateTripInputSchema)
    .output(TripSchema)
    .mutation(async ({ input, ctx }) => {
      return tripService.create(input, ctx.user.id)
    }),

  update: protectedProcedure
    .meta({
      openapi: {
        method: 'PATCH',
        path: '/trips/{id}',
        tags: ['Trips'],
        summary: 'Обновить данные путешествия',
        protect: true,
      },
    })
    .input(UpdateTripInputSchema)
    .output(TripSchema)
    .mutation(async ({ input, ctx }) => {
      return tripService.update(input.id, input.details, ctx.user.id, ctx.user.role)
    }),

  generateWeather: protectedProcedure
    .meta({
      openapi: {
        method: 'POST',
        path: '/trips/{tripId}/weather/generate',
        tags: ['Trips'],
        summary: 'Сгенерировать или загрузить из кэша БД сводку погоды и климата',
        protect: true,
      },
    })
    .input(GenerateWeatherInputSchema)
    .output(GenerateWeatherOutputSchema)
    .mutation(async ({ input, ctx }) => {
      return tripService.generateWeather(
        input.tripId,
        input.placeId,
        input.placeIds,
        input.forceRefresh ?? false,
        ctx.user.id,
        ctx.user.role,
      )
    }),

  addParticipant: protectedProcedure
    .meta({
      openapi: {
        method: 'POST',
        path: '/trips/{tripId}/participants',
        tags: ['Trips'],
        summary: 'Добавить участника в путешествие по ID',
        protect: true,
      },
    })
    .input(AddParticipantInputSchema)
    .output(z.void())
    .mutation(async ({ input, ctx }) => {
      return tripService.addParticipant(input.tripId, input.userId, ctx.user.id, ctx.user.role)
    }),

  delete: protectedProcedure
    .meta({
      openapi: {
        method: 'DELETE',
        path: '/trips/{tripId}',
        tags: ['Trips'],
        summary: 'Удалить путешествие',
        protect: true,
      },
    })
    .input(GetTripByIdInputSchema)
    .output(TripSchema.omit({ participants: true }))
    .mutation(async ({ input, ctx }) => {
      return tripService.delete(input.tripId, ctx.user.id, ctx.user.role)
    }),
}
