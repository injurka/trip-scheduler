import { MarkdownLibrarySchema } from '@injurka/trip-contract/markdown'
import { z } from 'zod'
import { DayWithActivitiesSchema } from '../day/day.schemas'
import { CityIdsInputSchema, TripCityRefSchema } from '../geo/geo.schemas'
import { TripSectionSchema } from '../trip-section/trip-section.schemas'
import { UserSchema } from '../user/user.schemas'

export const TripParticipantSchema = UserSchema.pick({
  id: true,
  name: true,
  avatarUrl: true,
})

export const CityWeatherSchema = z.object({
  city: z.string(),
  tempAverage: z.number().nullable(),
  tempMin: z.number().nullable(),
  tempMax: z.number().nullable(),
  feelsLike: z.number().nullable().optional(),
  rainyDays: z.number().nullable().optional(),
  precipitationProbability: z.number().nullable().optional(),
  precipitationType: z.string().nullable().optional(),
  windSpeed: z.number().nullable().optional(),
  windDescription: z.string().nullable().optional(),
  seasonality: z.enum(['low', 'medium', 'high', 'peak']).nullable().optional(),
  seasonalityDescription: z.string().nullable().optional(),
  daylight: z.string().nullable().optional(),
  daylightDescription: z.string().nullable().optional(),
  clothingRecommendation: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  updatedAt: z.string(),
})

export const TripWeatherSchema = z.record(z.string(), CityWeatherSchema)

export const TripSchema = z.object({
  timeZone: z.string().nullable().optional(),
  id: z.string().uuid(),
  userId: z.string().uuid(),
  title: z.string(),
  imageUrl: z.string().nullable(),
  description: z.string().nullable(),
  descriptionShort: z.string().nullable(),
  startDate: z.union([z.date(), z.string()]),
  endDate: z.union([z.date(), z.string()]),
  cityRefs: z.array(TripCityRefSchema).optional(),
  status: z.enum(['completed', 'planned', 'draft']),
  budget: z.number().nullable(),
  currency: z.string().nullable(),
  participants: z.array(TripParticipantSchema),
  tags: z.array(z.string()),
  markdownLibrary: MarkdownLibrarySchema.nullable().optional(),
  weatherByPlaceId: TripWeatherSchema.nullable().optional(),
  visibility: z.enum(['public', 'private']),
  createdAt: z.date(),
  updatedAt: z.date(),
})

export const TripWithDaysSchema = TripSchema.extend({
  days: z.array(DayWithActivitiesSchema),
  sections: z.array(TripSectionSchema).optional().default([]),
})

export const GetTripByIdInputSchema = z.object({
  tripId: z.string().uuid(),
})

export const ShareSlugSchema = z.string()
  .min(3, 'Slug должен содержать не менее 3 символов.')
  .max(80, 'Slug должен содержать не более 80 символов.')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Используйте латинские строчные буквы, цифры и дефис между словами.')
  .refine(slug => !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(slug), 'Slug не должен совпадать с UUID путешествия.')

export const GetTripByShareSlugInputSchema = z.object({
  slug: z.string().min(1).max(128),
})

export const CreateTripShareLinkInputSchema = z.object({
  tripId: z.string().uuid(),
})

export const CheckShareSlugAvailabilityInputSchema = z.object({
  tripId: z.string().uuid(),
  slug: ShareSlugSchema,
})

export const UpdateTripInputSchema = z.object({
  id: z.string().uuid(),
  details: TripSchema.pick({
    title: true,
    description: true,
    descriptionShort: true,
    startDate: true,
    endDate: true,
    status: true,
    budget: true,
    currency: true,
    tags: true,
    visibility: true,
    imageUrl: true,
    markdownLibrary: true,
    weatherByPlaceId: true,
  }).partial().extend({
    cityIds: CityIdsInputSchema.optional(),
    participantIds: z.array(z.string().uuid()).optional(),
    shareSlug: ShareSlugSchema.optional(),
  }),
})

export const GenerateWeatherInputSchema = z.object({
  tripId: z.string().uuid(),
  placeId: z.string().uuid().optional(),
  placeIds: CityIdsInputSchema.optional(),
  forceRefresh: z.boolean().optional().default(false),
}).refine(input => !(input.placeId && input.placeIds?.length), {
  message: 'Передайте placeId или placeIds.',
  path: ['placeId'],
})

export const GenerateWeatherOutputSchema = z.object({
  weatherByPlaceId: TripWeatherSchema,
  fromCache: z.boolean(),
})

export const CreateTripInputSchema = TripSchema.pick({
  title: true,
}).extend({
  creationSource: z.enum(['manual', 'import']).optional(),
  cityIds: CityIdsInputSchema.optional(),
  description: z.string().optional(),
  startDate: z.union([z.date(), z.string()]).optional(),
  endDate: z.union([z.date(), z.string()]).optional(),
  shareSlug: ShareSlugSchema.optional(),
})

// Only the internal AI transport can create a trip with the 'ai' source.
export type TripCreation = Omit<z.infer<typeof CreateTripInputSchema>, 'creationSource'> & {
  creationSource?: z.infer<typeof CreateTripInputSchema>['creationSource'] | 'ai'
}

export const ListTripsInputSchema = z.object({
  tab: z.enum(['my', 'public']).optional(),
  search: z.string().optional(),
  statuses: z.array(z.enum(['completed', 'planned', 'draft'])).optional(),
  tags: z.array(z.string()).optional(),
  cityIds: CityIdsInputSchema.optional(),
  userIds: z.array(z.string().uuid()).optional(),
}).optional()

export const ListTripsByUserInputSchema = z.object({
  userId: z.string().uuid(),
  limit: z.number().min(1).max(10).optional().default(3),
})

export const AddParticipantInputSchema = z.object({
  tripId: z.string().uuid(),
  userId: z.string().uuid(),
})
