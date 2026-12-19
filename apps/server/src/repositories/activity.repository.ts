import type { z } from 'zod'
import type { CreateActivityInputSchema, ScheduleInputSchema, UpdateActivityInputSchema } from '~/modules/activity/activity.schemas'
import { and, eq } from 'drizzle-orm'
import { v4 as uuidv4 } from 'uuid'
import { measureDbQuery } from '~/lib/db-monitoring'
import { createTRPCError } from '~/lib/trpc'
import { db } from '../../db'
import { activities } from '../../db/schema'

type ActivityInsert = typeof activities.$inferInsert

export const activityRepository = {
  async reschedule({ dayId, changes }: z.infer<typeof ScheduleInputSchema>) {
    return measureDbQuery('activities', 'transaction', () => db.transaction(async (tx) => {
      // Lock in a stable order even if two participants reorder the same day.
      for (const { id, before, after } of [...changes].sort((a, b) => a.id.localeCompare(b.id))) {
        const [row] = await tx.update(activities).set(after).where(and(
          eq(activities.dayId, dayId),
          eq(activities.id, id),
          eq(activities.startTime, before.startTime),
          eq(activities.endTime, before.endTime),
          eq(activities.status, before.status),
        )).returning({ id: activities.id })

        if (!row)
          throw createTRPCError('CONFLICT', 'Расписание изменилось. Обновите день перед повторной попыткой.')
      }

      return { dayId }
    }))
  },

  /**
   * Создает новую активность.
   * @param data - Данные для создания активности.
   * @returns Созданный объект активности.
   */
  async create(data: z.infer<typeof CreateActivityInputSchema>) {
    const [newActivity] = await db
      .insert(activities)
      .values({
        ...data,
        tag: data.tag ?? null,
        id: uuidv4(),
        sections: data.sections ?? [],
      } as ActivityInsert)
      .returning()

    return newActivity
  },

  /**
   * Обновляет существующую активность.
   * @param data - Полный объект активности с ID.
   * @returns Обновленный объект активности или null, если не найден.
   */
  async update(data: z.infer<typeof UpdateActivityInputSchema>) {
    const { id, ...updateData } = data
    const [updatedActivity] = await db
      .update(activities)
      .set({ ...updateData, sections: updateData.sections ?? [] } as ActivityInsert)
      .where(eq(activities.id, id))
      .returning()

    return updatedActivity || null
  },

  /**
   * Удаляет активность по ее ID.
   * @param id - ID активности для удаления.
   * @returns Объект удаленной активности или null, если не найден.
   */
  async delete(id: string) {
    const [deletedActivity] = await db
      .delete(activities)
      .where(eq(activities.id, id))
      .returning()

    return deletedActivity || null
  },

  /**
   * Находит активность по ID и возвращает ее вместе с ID владельца путешествия.
   */
  async findByIdWithOwner(id: string) {
    return await db.query.activities.findFirst({
      where: eq(activities.id, id),
      with: {
        day: {
          with: {
            trip: {
              columns: {
                userId: true,
              },
            },
          },
        },
      },
    })
  },
}
