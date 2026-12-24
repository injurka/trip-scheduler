import { ActivitySectionSchema } from '@injurka/trip-contract/activity-section'
import { z } from 'zod'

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
