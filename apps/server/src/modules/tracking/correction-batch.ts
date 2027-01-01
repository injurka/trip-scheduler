import type { MetroRoute } from '@limiteddissolve/track-processing'
import { blocksMetroRoute, calendarDayBounds, canExcludeReviewFix, hasAcceptableTrackPointAccuracy, inspectTrackGeometry, MAX_ACCURACY_M, maxMetroPauseMs, trackGeometryActions, trackGeometryContextMs } from '@limiteddissolve/track-processing'
import { TRPCError } from '@trpc/server'
import { db } from 'db'
import { trackActivityCorrections, trackPoints } from 'db/schema'
import { and, eq, gte, inArray, isNotNull, isNull, lte, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { measureDbQuery } from '~/lib/db-monitoring'
import { TrackActivityTypeSchema, TrackingTimeZoneSchema } from './tracking.schemas'

export const CorrectionDraftSchema = z.object({
  id: z.string().uuid(),
  sessionId: z.string().min(4).max(64),
  startedAt: z.number().int().positive().max(8_640_000_000_000_000),
  endedAt: z.number().int().positive().max(8_640_000_000_000_000),
  activity: TrackActivityTypeSchema,
  point: z.boolean().optional(),
  metroRouteKey: z.string().min(1).max(512).optional(),
  geometryAction: z.enum(trackGeometryActions).nullable().optional(),
}).refine(c => !c.metroRouteKey || (c.activity === 'metro' && !c.geometryAction && !c.point && c.endedAt - c.startedAt <= maxMetroPauseMs), 'Некорректная поездка в метро').refine(c => (c.endedAt > c.startedAt || (c.point && c.endedAt === c.startedAt)) && c.endedAt - c.startedAt <= (c.geometryAction ? 300_000 : 26 * 3600_000), 'Некорректный интервал').refine(c => c.geometryAction !== 'exclude-manual' || c.startedAt === c.endedAt, 'Исключить можно только одну точку')
export const CorrectionBatchSchema = z.object({
  tripId: z.string().uuid().optional(),
  dayUtc: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeZone: TrackingTimeZoneSchema.optional(),
  additions: z.array(CorrectionDraftSchema).max(200),
  removals: z.array(z.string().uuid()).max(200),
}).refine(b => b.additions.length + b.removals.length > 0 && b.additions.length + b.removals.length <= 200, 'В пакете должно быть от 1 до 200 изменений')

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

async function validatedMetroRoute(tx: Transaction, userId: string, correction: z.infer<typeof CorrectionDraftSchema>, batch: z.infer<typeof CorrectionBatchSchema>): Promise<MetroRoute> {
  // Clients select a catalog key. Never accept arbitrary paths, distances or station names.
  const from = new Date(correction.startedAt)
  const to = new Date(correction.endedAt)
  const rows = await measureDbQuery('track_points', 'select', () => tx.select().from(trackPoints).where(and(
    eq(trackPoints.userId, userId),
    or(isNull(trackPoints.accuracy), and(gte(trackPoints.accuracy, 0), lte(trackPoints.accuracy, MAX_ACCURACY_M))),
    gte(trackPoints.tsUtc, from),
    lte(trackPoints.tsUtc, to),
  )).orderBy(trackPoints.tsUtc).limit(3))
  const anchors = rows.map(p => ({ ...p, tsUtc: p.tsUtc.getTime() }))
  if (anchors.length !== 2 || anchors.some(p => p.sessionId !== correction.sessionId)
    || anchors[0].tsUtc !== correction.startedAt || anchors[1].tsUtc !== correction.endedAt) {
    throw new TRPCError({ code: 'CONFLICT', message: 'Границы паузы изменились. Обновите трек.' })
  }
  const saved = await measureDbQuery('track_activity_corrections', 'select', () => tx.select().from(trackActivityCorrections).where(and(
    eq(trackActivityCorrections.userId, userId),
    eq(trackActivityCorrections.sessionId, correction.sessionId),
    lte(trackActivityCorrections.startedAt, to),
    gte(trackActivityCorrections.endedAt, from),
  )))
  // Two consecutive fixes can only conflict with an active estimate for this exact gap.
  // A new fix may have split an obsolete longer estimate into two shorter legs.
  const conflicts = saved.filter(c => !batch.removals.includes(c.id)).some(c =>
    (c.metroRoute && c.startedAt.getTime() === correction.startedAt && c.endedAt.getTime() === correction.endedAt)
    || blocksMetroRoute({ ...c, startedAt: c.startedAt.getTime(), endedAt: c.endedAt.getTime(), createdAt: c.createdAt.getTime() }, correction))
  || batch.additions.some(c => c.id !== correction.id && ((c.metroRouteKey && c.startedAt === correction.startedAt)
    || blocksMetroRoute({ ...c, createdAt: 0 }, correction)))
  if (conflicts)
    throw new TRPCError({ code: 'CONFLICT', message: 'Для этого участка уже есть другая правка.' })
  const { matchMetroGap } = await import('@limiteddissolve/track-processing/src/metro-catalog')
  const route = matchMetroGap(anchors[0], anchors[1]).find(r => r.key === correction.metroRouteKey)
  if (!route)
    throw new TRPCError({ code: 'CONFLICT', message: 'Маршрут больше не соответствует паузе. Обновите трек.' })
  return route
}

export async function saveCorrectionBatch(userId: string, input: z.infer<typeof CorrectionBatchSchema>, enforceDay = true) {
  const bounds = calendarDayBounds(input.dayUtc, input.timeZone)
  const from = bounds.from.getTime()
  const until = bounds.to.getTime()
  const ids = input.additions.map(c => c.id)
  if (new Set(ids).size !== ids.length || input.removals.some(id => ids.includes(id)))
    throw new TRPCError({ code: 'BAD_REQUEST', message: 'Повторяющиеся идентификаторы правок' })
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`corrections:${userId}`}))`)
    const removed = input.removals.length ? await tx.select().from(trackActivityCorrections).where(and(eq(trackActivityCorrections.userId, userId), inArray(trackActivityCorrections.id, input.removals))) : []
    if (enforceDay && removed.some(c => c.startedAt.getTime() < from || c.endedAt.getTime() >= until))
      throw new TRPCError({ code: 'BAD_REQUEST', message: 'Исправление относится к другому дню' })
    const [latest] = await tx.select({ time: sql<Date | string | null>`max(${trackActivityCorrections.createdAt})` }).from(trackActivityCorrections).where(eq(trackActivityCorrections.userId, userId))
    let time = Math.max(Date.now(), latest.time ? new Date(latest.time).getTime() + 1 : 0)
    for (const correction of input.additions) {
      if (enforceDay && (correction.startedAt < from || correction.endedAt >= until))
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Все исправления должны относиться к выбранному дню' })
      const [existing] = await tx.select().from(trackActivityCorrections).where(eq(trackActivityCorrections.id, correction.id))
      if (existing) {
        if (existing.userId !== userId || existing.sessionId !== correction.sessionId || existing.startedAt.getTime() !== correction.startedAt || existing.endedAt.getTime() !== correction.endedAt || existing.activity !== correction.activity || (existing.geometryAction ?? null) !== (correction.geometryAction ?? null) || existing.metroRoute?.key !== correction.metroRouteKey)
          throw new TRPCError({ code: 'CONFLICT', message: 'Исправление с таким ID уже существует' })
        continue
      }
      if (correction.metroRouteKey) {
        const metroRoute = await validatedMetroRoute(tx, userId, correction, input)
        await tx.insert(trackActivityCorrections).values({
          id: correction.id,
          userId,
          sessionId: correction.sessionId,
          activity: 'metro',
          metroRoute,
          startedAt: new Date(correction.startedAt),
          endedAt: new Date(correction.endedAt),
          createdAt: new Date(time++),
        })
        continue
      }
      const [point] = await tx.select({ id: trackPoints.id }).from(trackPoints).where(and(eq(trackPoints.userId, userId), eq(trackPoints.sessionId, correction.sessionId), gte(trackPoints.tsUtc, new Date(correction.startedAt)), lte(trackPoints.tsUtc, new Date(correction.endedAt)))).limit(1)
      if (!point)
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'В интервале нет GPS-точек этой записи' })
      if (correction.geometryAction) {
        if (correction.geometryAction === 'exclude-manual') {
          const matches = await tx.select({ accuracy: trackPoints.accuracy }).from(trackPoints).where(and(
            eq(trackPoints.userId, userId),
            eq(trackPoints.sessionId, correction.sessionId),
            eq(trackPoints.tsUtc, new Date(correction.startedAt)),
          )).limit(2)
          if (matches.length !== 1)
            throw new TRPCError({ code: 'CONFLICT', message: 'В это время записано несколько точек GPS.' })
          if (!canExcludeReviewFix(matches[0]))
            throw new TRPCError({ code: 'CONFLICT', message: 'Эту GPS-точку сейчас нельзя исключить.' })
        }
        else {
          const context = await tx.select().from(trackPoints).where(and(
            eq(trackPoints.userId, userId),
            eq(trackPoints.sessionId, correction.sessionId),
            gte(trackPoints.tsUtc, new Date(Math.max(from, correction.startedAt - trackGeometryContextMs))),
            lte(trackPoints.tsUtc, new Date(Math.min(until - 1, correction.endedAt + trackGeometryContextMs))),
          )).orderBy(trackPoints.tsUtc)
          const result = inspectTrackGeometry(context.filter(hasAcceptableTrackPointAccuracy).map(p => ({ ...p, tsUtc: p.tsUtc.getTime() })), correction.startedAt, correction.endedAt)
          if (result?.action !== correction.geometryAction)
            throw new TRPCError({ code: 'CONFLICT', message: 'Точки участка изменились. Проверьте участок ещё раз.' })
        }
        const overlapping = await tx.select({ id: trackActivityCorrections.id }).from(trackActivityCorrections).where(and(
          eq(trackActivityCorrections.userId, userId),
          eq(trackActivityCorrections.sessionId, correction.sessionId),
          isNotNull(trackActivityCorrections.geometryAction),
          lte(trackActivityCorrections.startedAt, new Date(correction.endedAt)),
          gte(trackActivityCorrections.endedAt, new Date(correction.startedAt)),
        ))
        if (overlapping.some(entry => !input.removals.includes(entry.id)))
          throw new TRPCError({ code: 'CONFLICT', message: 'Для этого участка уже сохранена правка GPS.' })
      }
      await tx.insert(trackActivityCorrections).values({ ...correction, userId, startedAt: new Date(correction.startedAt), endedAt: new Date(correction.endedAt), createdAt: new Date(time++) })
    }
    if (input.removals.length)
      await tx.delete(trackActivityCorrections).where(and(eq(trackActivityCorrections.userId, userId), inArray(trackActivityCorrections.id, input.removals)))
    return { success: true }
  })
}
