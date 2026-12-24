import type { z } from 'zod'
import type { users } from '../../db/schema'
import type { GeoPlaceRef, TripCityRef } from '~/modules/geo/geo.schemas'
import type { CreateTripInputSchema, ListTripsInputSchema, UpdateTripInputSchema } from '~/modules/trip/trip.schemas'
import { randomBytes } from 'node:crypto'
import { and, asc, count, desc, eq, ilike, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm'
import { v4 as uuidv4 } from 'uuid'
import { measureDbQuery } from '~/lib/db-monitoring'
import { geoRepository } from '~/repositories/geo.repository'
import { db } from '../../db'
import { activities, days, memories, tripGeoPlaces, tripImages, tripNotes, tripParticipants, trips, tripSections } from '../../db/schema'

const RU_TO_EN_MAP: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
}

function createTripShareSlug(title: string): string {
  const titleSlug = title
    .toLowerCase()
    .split('')
    .map(char => RU_TO_EN_MAP[char] ?? char)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '')
  const randomToken = randomBytes(9).toString('hex')

  return `${titleSlug || 'trip'}-${randomToken}`
}

const withParticipants = {
  participants: {
    with: {
      user: {
        columns: {
          id: true,
          name: true,
          avatarUrl: true,
        },
      },
    },
  },
} as const

const withFullTripData = {
  ...withParticipants,
  sections: {
    orderBy: asc(tripSections.order),
  },
}

function mapTripParticipants<T extends { participants: Array<{ user: Pick<typeof users.$inferSelect, 'id' | 'name' | 'avatarUrl'> }> }>(trip: T | null | undefined) {
  if (!trip)
    return null

  return {
    ...trip,
    participants: trip.participants.map(p => p.user),
  }
}

async function hydrateTripCities<T extends { id: string }>(items: T[]) {
  if (!items.length)
    return items.map(trip => ({ ...trip, cityRefs: [] as TripCityRef[] }))

  const tripIds = items.map(trip => trip.id)
  const links = await db.select({
    tripId: tripGeoPlaces.tripId,
    position: tripGeoPlaces.position,
    placeId: tripGeoPlaces.placeId,
  })
    .from(tripGeoPlaces)
    .where(inArray(tripGeoPlaces.tripId, tripIds))
    .orderBy(asc(tripGeoPlaces.tripId), asc(tripGeoPlaces.position))

  const placeIds = [...new Set(links.map(link => link.placeId))]
  const places = await geoRepository.getByIds({ ids: placeIds, locale: 'ru' })
  const placesById = new Map<string, Omit<GeoPlaceRef, 'id'> & { id: string }>(places.map(place => [place.id, place]))
  const linksByTripId = new Map<string, typeof links>()
  for (const link of links) {
    const tripLinks = linksByTripId.get(link.tripId) ?? []
    tripLinks.push(link)
    linksByTripId.set(link.tripId, tripLinks)
  }

  return items.map((trip) => {
    const tripLinks = linksByTripId.get(trip.id) ?? []
    const cityRefs: TripCityRef[] = []

    for (const link of tripLinks) {
      const place = placesById.get(link.placeId)
      if (!place)
        continue

      cityRefs.push({ ...place, position: link.position })
    }

    return { ...trip, cityRefs }
  })
}

export const tripRepository = {
  async sectionSummary(tripId: string) {
    return measureDbQuery('trips', 'select', async () => {
      const media = and(eq(memories.tripId, tripId), isNotNull(memories.imageId))
      const notes = and(eq(tripNotes.tripId, tripId), ne(tripNotes.type, 'folder'))
      const [[mediaRow], previews, [noteRow], [latest]] = await Promise.all([
        db.select({ total: count() }).from(memories).where(media),
        db.select({ src: sql<string>`${tripImages.variants}->>'small'` }).from(memories).innerJoin(tripImages, eq(memories.imageId, tripImages.id)).where(and(media, eq(tripImages.tripId, tripId), eq(tripImages.mediaType, 'image'), sql`${tripImages.variants}->>'small' is not null`)).orderBy(desc(memories.createdAt)).limit(4),
        db.select({ total: count() }).from(tripNotes).where(notes),
        db.select({ title: tripNotes.title }).from(tripNotes).where(notes).orderBy(desc(tripNotes.updatedAt)).limit(1),
      ])
      return {
        memories: { value: mediaRow?.total ?? 0, photos: previews.map(item => item.src), detail: mediaRow?.total ? 'Фото и видео' : 'Пока нет медиа' },
        notes: { value: noteRow?.total ?? 0, detail: latest?.title || 'Пока нет заметок' },
      }
    })
  },

  /**
   * Проверяет, имеет ли пользователь полный доступ к путешествию
   * (является ли он создателем или добавленным участником).
   */
  async hasAccess(tripId: string, userId: string): Promise<boolean> {
    return measureDbQuery('trips', 'select', async () => {
      // 1. Проверяем, является ли пользователь создателем
      const trip = await db.query.trips.findFirst({
        where: eq(trips.id, tripId),
        columns: { userId: true }, // Берем только userId для экономии памяти
      })

      if (trip?.userId === userId) {
        return true
      }

      // 2. Если не создатель, проверяем, есть ли он в таблице участников
      const participant = await db.query.tripParticipants.findFirst({
        where: and(
          eq(tripParticipants.tripId, tripId),
          eq(tripParticipants.userId, userId),
        ),
        columns: { userId: true },
      })

      return !!participant
    })
  },

  /**
   * Получает все путешествия с применением фильтров.
   */
  async getAll(filters?: z.infer<typeof ListTripsInputSchema>, userId?: string) {
    return measureDbQuery('trips', 'select', async () => {
      const conditions = []

      if (filters?.tab === 'public') {
        conditions.push(eq(trips.visibility, 'public'))
      }
      else if (filters?.tab === 'my' && userId) {
        const userTripsSubquery = db
          .select({ tripId: tripParticipants.tripId })
          .from(tripParticipants)
          .where(eq(tripParticipants.userId, userId))
        conditions.push(inArray(trips.id, userTripsSubquery))
      }

      if (filters?.search) {
        const searchPattern = `%${filters.search}%`
        conditions.push(or(
          ilike(trips.title, searchPattern),
          ilike(trips.description, searchPattern),
        ))
      }
      if (filters?.statuses && filters.statuses.length > 0) {
        conditions.push(inArray(trips.status, filters.statuses))
      }
      if (filters?.tags && filters.tags.length > 0) {
        const tagsArray = `{${filters.tags.join(',')}}`
        conditions.push(sql`${trips.tags} ?| ${tagsArray}`)
      }
      if (filters?.cityIds && filters.cityIds.length > 0) {
        const tripsWithSelectedCities = db
          .selectDistinct({ tripId: tripGeoPlaces.tripId })
          .from(tripGeoPlaces)
          .where(inArray(tripGeoPlaces.placeId, filters.cityIds))
        conditions.push(inArray(trips.id, tripsWithSelectedCities))
      }
      if (filters?.userIds && filters.userIds.length > 0) {
        const subquery = db
          .selectDistinct({ tripId: tripParticipants.tripId })
          .from(tripParticipants)
          .where(inArray(tripParticipants.userId, filters.userIds))
        conditions.push(inArray(trips.id, subquery))
      }

      const result = await db.query.trips.findMany({
        columns: filters?.tab === 'my' && userId ? undefined : { markdownLibrary: false },
        where: and(...conditions),
        orderBy: (trips, { desc }) => [desc(trips.startDate), desc(trips.createdAt)],
        with: withParticipants,
      })

      const mapped = result.map(mapTripParticipants).filter((trip): trip is NonNullable<typeof trip> => !!trip)
      return await hydrateTripCities(mapped)
    })
  },

  /**
   * Получает список уникальных тегов, опционально фильтруя по поисковому запросу.
   */
  async getUniqueTags(query?: string) {
    return measureDbQuery('trips', 'select', async () => {
      const searchParam = query ? `%${query}%` : '%'
      const result = await db.execute(sql`
        SELECT DISTINCT tag
        FROM ${trips}, jsonb_array_elements_text(${trips.tags}) AS tag
        WHERE tag ILIKE ${searchParam}
        ORDER BY tag
        LIMIT 20
      `)
      return result.rows.map(row => row.tag as string).filter(Boolean)
    })
  },

  /**
   * Получает путешествие по ID.
   */
  async getById(id: string) {
    return measureDbQuery('trips', 'select', async () => {
      const result = await db.query.trips.findFirst({
        where: eq(trips.id, id),
        with: withFullTripData,
      })

      const mapped = mapTripParticipants(result)
      if (!mapped)
        return null
      const [hydrated] = await hydrateTripCities([mapped])
      return hydrated
    })
  },

  /**
   * Получает путешествие со всеми прикрепленными изображениями (для подсчета квот и удаления файлов).
   */
  async getByIdWithImages(id: string) {
    return measureDbQuery('trips', 'select', async () => {
      return await db.query.trips.findFirst({
        where: eq(trips.id, id),
        with: {
          images: {
            columns: {
              url: true,
              variants: true,
              sizeBytes: true,
            },
          },
        },
      })
    })
  },

  /**
   * Получает путешествие со всеми днями и активностями.
   */
  async getByIdWithDays(id: string) {
    return measureDbQuery('trips', 'select', async () => {
      const result = await db.query.trips.findFirst({
        where: eq(trips.id, id),
        with: {
          ...withFullTripData,
          days: {
            orderBy: days.date,
            with: {
              activities: {
                orderBy: activities.startTime,
              },
            },
          },
        },
      })

      const mapped = mapTripParticipants(result)
      if (!mapped)
        return null
      const [hydrated] = await hydrateTripCities([mapped])
      return hydrated
    })
  },

  async getByShareSlug(shareSlug: string) {
    return measureDbQuery('trips', 'select', async () => {
      const result = await db.query.trips.findFirst({
        where: eq(trips.shareSlug, shareSlug),
        with: {
          ...withFullTripData,
          days: {
            orderBy: days.date,
            with: {
              activities: {
                orderBy: activities.startTime,
              },
            },
          },
        },
      })

      const mapped = mapTripParticipants(result)
      if (!mapped)
        return null
      const [hydrated] = await hydrateTripCities([mapped])
      return hydrated
    })
  },

  async isShareSlugAvailable(shareSlug: string, exceptTripId?: string): Promise<boolean> {
    return measureDbQuery('trips', 'select', async () => {
      const where = exceptTripId
        ? and(eq(trips.shareSlug, shareSlug), ne(trips.id, exceptTripId))
        : eq(trips.shareSlug, shareSlug)
      const matchingTrip = await db.query.trips.findFirst({
        where,
        columns: { id: true },
      })

      return !matchingTrip
    })
  },

  async getOrCreateShareSlug(id: string, title: string): Promise<string | null> {
    return measureDbQuery('trips', 'update', async () => {
      const currentTrip = await db.query.trips.findFirst({
        where: eq(trips.id, id),
        columns: { shareSlug: true },
      })

      if (!currentTrip)
        return null

      if (currentTrip.shareSlug)
        return currentTrip.shareSlug

      const [updatedTrip] = await db
        .update(trips)
        .set({ shareSlug: createTripShareSlug(title) })
        .where(and(eq(trips.id, id), isNull(trips.shareSlug)))
        .returning({ shareSlug: trips.shareSlug })

      if (updatedTrip?.shareSlug)
        return updatedTrip.shareSlug

      // A concurrent share request may have filled this field first.
      const concurrentTrip = await db.query.trips.findFirst({
        where: eq(trips.id, id),
        columns: { shareSlug: true },
      })

      return concurrentTrip?.shareSlug ?? null
    })
  },

  /**
   * Обновляет детали путешествия.
   * @returns Обновленный объект путешествия или null.
   */
  async update(
    id: string,
    details: z.infer<typeof UpdateTripInputSchema>['details'],
  ) {
    return measureDbQuery('trips', 'update', async () => {
      const { startDate, endDate, participantIds, cityIds, ...restDetails } = details

      const updatePayload = {
        ...restDetails,
        updatedAt: new Date(),
        ...(startDate && {
          startDate: startDate instanceof Date ? startDate.toISOString().split('T')[0] : startDate,
        }),
        ...(endDate && {
          endDate: endDate instanceof Date ? endDate.toISOString().split('T')[0] : endDate,
        }),
      }

      const updatedTrip = await db.transaction(async (tx) => {
        if (Object.keys(restDetails).length > 0 || startDate || endDate) {
          await tx
            .update(trips)
            .set(updatePayload)
            .where(eq(trips.id, id))
        }

        if (cityIds !== undefined) {
          await tx.delete(tripGeoPlaces).where(eq(tripGeoPlaces.tripId, id))

          if (cityIds.length > 0) {
            await tx.insert(tripGeoPlaces).values(cityIds.map((placeId, position) => ({
              tripId: id,
              position,
              placeId,
            })))
          }
        }

        if (participantIds) {
          const currentParticipants = await tx.query.tripParticipants.findMany({
            where: eq(tripParticipants.tripId, id),
            columns: { userId: true },
          })
          const currentParticipantIds = currentParticipants.map(p => p.userId)

          const idsToAdd = participantIds.filter(pid => !currentParticipantIds.includes(pid))
          const idsToRemove = currentParticipantIds.filter(pid => !participantIds.includes(pid))

          if (idsToRemove.length > 0) {
            await tx
              .delete(tripParticipants)
              .where(and(
                eq(tripParticipants.tripId, id),
                inArray(tripParticipants.userId, idsToRemove),
              ))
          }

          if (idsToAdd.length > 0) {
            await tx
              .insert(tripParticipants)
              .values(idsToAdd.map(userId => ({ tripId: id, userId })))
          }
        }

        const result = await tx.query.trips.findFirst({
          where: eq(trips.id, id),
          with: withFullTripData,
        })

        return result
      })

      const mapped = mapTripParticipants(updatedTrip)
      if (!mapped)
        return null
      const [hydrated] = await hydrateTripCities([mapped])
      return hydrated
    })
  },

  async updateWeatherPayload(
    id: string,
    payload: {
      weatherByPlaceId: NonNullable<typeof trips.$inferSelect.weatherByPlaceId>
    },
  ) {
    return measureDbQuery('trips', 'update', async () => {
      await db.update(trips)
        .set({
          weatherByPlaceId: payload.weatherByPlaceId,
          updatedAt: new Date(),
        })
        .where(eq(trips.id, id))
    })
  },

  /**
   * Добавляет участника в путешествие.
   */
  async addParticipant(tripId: string, userId: string) {
    return measureDbQuery('tripParticipants', 'insert', async () => {
      await db.insert(tripParticipants)
        .values({ tripId, userId })
        .onConflictDoNothing()
    })
  },

  /**
   * Создает новое путешествие.
   * @returns Созданный объект путешествия.
   */
  async create(data: z.infer<typeof CreateTripInputSchema>, userId: string, selectedPlaces: GeoPlaceRef[] = []) {
    return measureDbQuery('trips', 'insert', async () => {
      const { startDate, endDate, cityIds: _cityIds, ...restData } = data

      const newStartDate = (startDate ? new Date(startDate) : new Date()).toISOString().split('T')[0]
      const newEndDate = (endDate ? new Date(endDate) : new Date(newStartDate)).toISOString().split('T')[0]

      const newTrip = await db.transaction(async (tx) => {
        const [createdTrip] = await tx
          .insert(trips)
          .values({
            id: uuidv4(),
            ...restData,
            userId,
            startDate: newStartDate,
            endDate: newEndDate,
          })
          .returning()

        await tx.insert(tripParticipants).values({
          tripId: createdTrip.id,
          userId,
        })

        if (selectedPlaces.length > 0) {
          await tx.insert(tripGeoPlaces).values(selectedPlaces.map((place, position) => ({
            tripId: createdTrip.id,
            position,
            placeId: place.id,
          })))
        }

        return createdTrip
      })

      const result = await db.query.trips.findFirst({
        where: eq(trips.id, newTrip.id),
        with: withFullTripData,
      })

      const mapped = mapTripParticipants(result)
      if (!mapped)
        return null
      const [hydrated] = await hydrateTripCities([mapped])
      return hydrated
    })
  },

  /**
   * Удаляет путешествие по ID.
   * @returns Удаленный объект или null.
   */
  async delete(id: string) {
    return measureDbQuery('trips', 'delete', async () => {
      const [deletedTrip] = await db.delete(trips).where(eq(trips.id, id)).returning()
      return deletedTrip || null
    })
  },

  /**
   * Получает последние N путешествий пользователя.
   */
  async listByUser(userId: string, limit: number) {
    return measureDbQuery('trips', 'select', async () => {
      const userTripsSubquery = db
        .select({ tripId: tripParticipants.tripId })
        .from(tripParticipants)
        .where(eq(tripParticipants.userId, userId))

      const result = await db.query.trips.findMany({
        columns: { markdownLibrary: false },
        where: and(
          inArray(trips.id, userTripsSubquery),
          eq(trips.visibility, 'public'),
        ),
        orderBy: (trips, { desc }) => [desc(trips.startDate), desc(trips.createdAt)],
        limit,
        with: withParticipants,
      })
      const mapped = result.map(mapTripParticipants).filter((trip): trip is NonNullable<typeof trip> => !!trip)
      return await hydrateTripCities(mapped)
    })
  },
}
