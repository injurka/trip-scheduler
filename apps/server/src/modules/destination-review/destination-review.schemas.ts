import { createSelectSchema } from 'drizzle-zod'
import { z } from 'zod'
import { countries, destinationReviews, geoPlaces } from '~/../db/schema'

// --- Output Schemas ---
export const CountrySchema = createSelectSchema(countries)

const BaseDestinationReviewSchema = createSelectSchema(destinationReviews)

// Строгая схема для метрик (только числа или строки-комментарии)
const MetricsRecordSchema = z.record(
  z.string(),
  z.union([z.number(), z.string(), z.null()]),
)

const TripSummarySchema = z.object({
  tripId: z.string().uuid(),
  title: z.string(),
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  visibility: z.enum(['public', 'private']),
  hasGallery: z.boolean(),
})

export const ReviewTripOptionSchema = TripSummarySchema.extend({ matchesCity: z.boolean() })
export const ReviewTripDaySchema = z.object({
  date: z.iso.date(),
  title: z.string().nullable(),
  mediaCount: z.number().int().nonnegative(),
})

const TripLinkSchema = TripSummarySchema.pick({ tripId: true }).extend({
  dates: z.array(z.iso.date()).max(366).refine(dates => new Set(dates).size === dates.length, 'Даты повторяются.'),
})

export const DestinationReviewSchema = BaseDestinationReviewSchema.extend({
  country: CountrySchema.optional().nullable(),
  trips: z.array(TripSummarySchema.extend({ dates: z.array(z.iso.date()) })),
  geoPlace: createSelectSchema(geoPlaces).optional().nullable(),

  metrics: z.preprocess(
    (val) => {
      if (typeof val === 'string') {
        try {
          return JSON.parse(val)
        }
        catch {
          return {}
        }
      }
      return val
    },
    MetricsRecordSchema,
  ),

  createdAt: z.preprocess(val => (typeof val === 'string' ? new Date(val) : val), z.date()),
  updatedAt: z.preprocess(val => (typeof val === 'string' ? new Date(val) : val), z.date()),
})

export const DestinationMapPointSchema = z.object({
  id: z.string(),
  type: z.string(),
  city: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  country: z.object({
    name: z.string(),
  }).nullable().optional(),
})

// --- Input Schemas ---
export const GetUserReviewsInputSchema = z.object({
  userId: z.string().uuid(),
  type: z.enum(['country', 'city']).optional(),
  limit: z.number().min(1).max(100).default(24),
  page: z.number().min(1).default(1),
  countryId: z.string().optional(),
  geoPlaceId: z.string().uuid().optional(),
  sortBy: z.enum([
    'createdAt',
    'rating',
    'safety',
    'culture',
    'infrastructure',
    'food',
    'prices',
    'nature',
    'vibe',
    'climate',
    'people',
    'entertainment',
  ]).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  selectedMetrics: z.array(z.string()).optional(),
})

export const CreateReviewInputSchema = z.object({
  type: z.enum(['country', 'city']),
  countryId: z.string(),
  geoPlaceId: z.string().uuid().nullable().optional(),
  city: z.string().nullable().optional(),
  coverUrl: z.string().nullable(),
  coverVariants: z.record(z.string(), z.string()).optional().nullable(),
  latitude: z.number(),
  longitude: z.number(),
  content: z.string().nullable(),
  metrics: MetricsRecordSchema,
  trips: z.array(TripLinkSchema).max(100).refine(links => new Set(links.map(link => link.tripId)).size === links.length, 'Поездки повторяются.').optional(),
})

export const UpdateReviewInputSchema = CreateReviewInputSchema.partial().extend({
  id: z.string().uuid(),
})

export const DeleteReviewInputSchema = z.object({
  id: z.string().uuid(),
})
