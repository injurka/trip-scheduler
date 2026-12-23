import { z } from 'zod'

const ActivitySectionBaseSchema = z.object({
  id: z.string(),
  isAttached: z.boolean().optional(),
  title: z.string().optional().nullable(),
  icon: z.string().optional().nullable(),
  color: z.string().optional().nullable(),
})

const ActivitySectionTextSchema = ActivitySectionBaseSchema.extend({
  type: z.literal('description'),
  text: z.string(),
})

const ActivitySectionGallerySchema = ActivitySectionBaseSchema.extend({
  type: z.literal('gallery'),
  imageUrls: z.array(z.string()),
})

const CoordinateSchema = z.tuple([z.number(), z.number()])

const PointTypeSchema = z.enum(['poi', 'start', 'via', 'end', 'connect'])

const MarkerStyleSchema = z.object({
  iconUrl: z.string().optional(),
  color: z.string().optional(),
  scale: z.number().optional(),
}).optional().nullable()

const MapPointSchema = z.object({
  id: z.string(),
  coordinates: CoordinateSchema,
  type: PointTypeSchema,
  style: MarkerStyleSchema,
  address: z.string().optional().nullable(),
  comment: z.string().optional().nullable(),
  externalUrl: z.string().url().optional().nullable(),
})

const MapRouteSchema = z.object({
  id: z.string(),
  title: z.string(),
  points: z.array(MapPointSchema),
  color: z.string().optional(),
  transportMode: z.enum(['foot', 'bike', 'car', 'transit', 'cable']).optional(),
  distance: z.number().optional(),
  duration: z.number().optional(),
  geometry: z.array(CoordinateSchema).optional(),
  isVisible: z.boolean(),
  isFetching: z.boolean().optional(),
  isDirect: z.boolean().optional(),
  source: z.enum(['gpx', 'road']).optional(),
})

const ActivitySectionGeolocationSchema = ActivitySectionBaseSchema.extend({
  type: z.literal('geolocation'),
  points: z.array(MapPointSchema),
  routes: z.array(MapRouteSchema),
  center: CoordinateSchema.optional().nullable(),
  zoom: z.number().optional().nullable(),
})

// Схема для поездки на метро
const MetroRideSchema = z.object({
  id: z.string(),
  startStationId: z.string().nullable().optional(),
  startStation: z.string(),
  endStationId: z.string().nullable().optional(),
  endStation: z.string(),
  lineId: z.string().nullable().optional(),
  lineName: z.string(),
  lineNumber: z.string().nullable().optional(),
  lineColor: z.string(),
  direction: z.string(),
  stops: z.number(),
})

const ActivitySectionMetroSchema = ActivitySectionBaseSchema.extend({
  type: z.literal('metro'),
  mode: z.enum(['free', 'city']).default('free'),
  systemId: z.string().nullable().default(null),
  showMap: z.boolean().optional(),
  rides: z.array(MetroRideSchema),
})

const BusRideSchema = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  route: z.string(),
  code: z.string().nullable().optional(),
  color: z.string().default('#F59E0B'),
  operator: z.string().nullable().optional(),
  direction: z.string().default(''),
  stops: z.number().default(0),
  walk: z.string().nullable().optional(),
  links: z.array(z.string()).optional(),
})

const ActivitySectionBusSchema = ActivitySectionBaseSchema.extend({
  type: z.literal('bus'),
  rides: z.array(BusRideSchema),
})

const ActivitySectionBookingSchema = ActivitySectionBaseSchema.extend({
  type: z.literal('booking'),
  bookingId: z.string(),
})

export const ActivitySectionSchema = z.discriminatedUnion('type', [
  ActivitySectionTextSchema,
  ActivitySectionGallerySchema,
  ActivitySectionGeolocationSchema,
  ActivitySectionMetroSchema,
  ActivitySectionBusSchema,
  ActivitySectionBookingSchema,
])

export const ActivitySchema = z.object({
  id: z.string(),
  timeZone: z.string().min(1).max(100).refine((timeZone) => {
    try {
      return !!new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone
    }
    catch {
      return false
    }
  }).nullish(),
  cityId: z.string().min(1).max(200).nullish(),
  startTime: z.string(),
  endTime: z.string(),
  title: z.string(),
  sections: z.array(ActivitySectionSchema).optional().nullable(),
  tag: z.enum(['transport', 'walk', 'food', 'attraction', 'relax', 'activity']).optional().nullable(),
  dayId: z.string(),
  status: z.enum(['none', 'completed', 'skipped']).default('none'),
})

export const CreateActivityInputSchema = ActivitySchema.pick({
  dayId: true,
  title: true,
  timeZone: true,
  cityId: true,
  startTime: true,
  endTime: true,
  tag: true,
  sections: true,
})

export const UpdateActivityInputSchema = ActivitySchema

export const DeleteActivityInputSchema = z.object({
  id: z.string().uuid(),
})

const clockTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
const scheduleSlot = ActivitySchema.pick({ status: true }).extend({
  startTime: clockTime,
  endTime: clockTime,
})
export const ScheduleInputSchema = z.object({
  dayId: z.string().uuid(),
  changes: z.array(z.object({
    id: z.string().uuid(),
    before: scheduleSlot,
    after: scheduleSlot,
  })).min(1).max(200).refine(rows => new Set(rows.map(row => row.id)).size === rows.length, 'Повтор активности'),
})
