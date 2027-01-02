import type { ActivityCorrection, ReviewPoint, TrackQualityIssue } from '@limiteddissolve/track-processing'
import { recordingQuality, reviewMetroGaps } from '@limiteddissolve/track-processing'
import { TRPCError } from '@trpc/server'
import { z } from 'zod'
import { createAiChatRequest, DEFAULT_AI_MODEL } from '~/lib/llm'
import { quotaService } from '~/services/quota.service'

const MetroDecision = z.object({
  decision: z.enum(['suggest', 'keep', 'insufficient']),
  index: z.number().int().nonnegative().nullable().optional(),
  reason: z.string().trim().min(1).max(400),
})

/** Limit the provider to ranking real paths. Only relative evidence leaves the server. */
export async function analyzeMetroPause(
  userId: string,
  context: ReviewPoint[],
  gap: Pick<TrackQualityIssue, 'startedAt' | 'endedAt' | 'sessionId'>,
  corrections: ActivityCorrection[],
  recordUsage: (userId: string, completion: Awaited<ReturnType<typeof createAiChatRequest>>) => Promise<void>,
) {
  const { startedAt, endedAt, sessionId } = gap
  const unavailable = { action: null, affectedFixes: 0, insufficient: true, reason: 'Не хватает точных замеров у станций для восстановления пути.' }
  const points = context.filter(p => p.sessionId === sessionId)
  const pauses = recordingQuality(points).issues.filter(i => i.kind === 'pause' && !i.positionJump)
  if (!pauses.some(i => i.startedAt === startedAt && i.endedAt === endedAt))
    return unavailable
  const { matchMetroGap } = await import('@limiteddissolve/track-processing/src/metro-catalog')
  // Other sessions can invalidate a gap but are never sent to the provider.
  const review = reviewMetroGaps(context, pauses, corrections, matchMetroGap).get(startedAt)
  if (!review || review.saved)
    return unavailable
  const { routes, arrivalConfirmation } = review
  const describe = (p: ReviewPoint) => ({ activity: p.activity, manual: p.activitySource === 'manual', sensor: p.deviceActivity, confidence: p.deviceActivityConfidence, speedKmh: p.speed == null ? null : Math.round(p.speed * 3.6) })
  await quotaService.checkLlmCreditQuota(userId)
  const completion = await createAiChatRequest({
    system: `Оцени гипотезу о поездке в метро во время паузы GPS. Все варианты уже проверены по станциям и времени. Используй только их индексы.
Проверь длительность, количество перегонов, наличие пересадки и движение до и после. Метка vehicle от телефона возможна и в метро. Ручная метка metro важнее датчика.
Если есть arrivalConfirmation, рядом с первым неточным замером вскоре появился более точный. Короткая остановка у станции может означать ожидание. Ходьба после выхода не описывает сам перегон.
continuesLine отмечает вариант, который согласуется с соседним перегоном по линии и направлению. Учитывай это при выборе между линиями.
Одна близость к станциям не доказывает поездку. При нескольких правдоподобных линиях или слабых данных выбери insufficient. Не придумывай маршрут, названия и замеры.
Верни JSON {"decision":"suggest"|"keep"|"insufficient","index":номер варианта при suggest или null,"reason":"кратко по-русски, до 350 символов"}.`,
    user: JSON.stringify({
      minutes: (endedAt - startedAt) / 60_000,
      arrivalConfirmation: arrivalConfirmation && {
        afterSeconds: Math.round(arrivalConfirmation.delayMs / 1000),
        accuracyM: Math.round(arrivalConfirmation.accuracyM),
        offsetM: Math.round(arrivalConfirmation.offsetM),
      },
      before: points.filter(p => p.tsUtc <= startedAt).slice(-4).map(describe),
      after: points.filter(p => p.tsUtc >= endedAt).slice(0, 4).map(describe),
      options: routes.map((r, index) => ({ index, distanceM: r.distanceM, minutes: r.minutes, stops: r.stops, transfer: r.lines.length > 1, continuesLine: review.continuationKey === r.key })),
    }),
  }, { model: DEFAULT_AI_MODEL, temperature: 0, max_tokens: 400, response_format: { type: 'json_object' } })
  await recordUsage(userId, completion)
  let result
  try {
    result = MetroDecision.parse(JSON.parse(completion.choices[0]?.message.content ?? ''))
  }
  catch {
    throw new TRPCError({ code: 'BAD_GATEWAY', message: 'ИИ не вернул корректный результат. Попробуйте ещё раз.' })
  }
  const route = result.decision === 'suggest' && result.index != null ? routes[result.index] : undefined
  if (result.decision === 'suggest' && !route)
    return { ...unavailable, reason: 'Предложенный путь отсутствует в списке подходящих маршрутов.' }
  return { action: null, affectedFixes: 0, insufficient: result.decision === 'insufficient', metroRouteKey: route?.key, reason: result.reason }
}
