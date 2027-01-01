import type { ReviewPoint } from '@limiteddissolve/track-processing'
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
  points: ReviewPoint[],
  startedAt: number,
  endedAt: number,
  recordUsage: (userId: string, completion: Awaited<ReturnType<typeof createAiChatRequest>>) => Promise<void>,
) {
  const anchors = points.filter(p => p.tsUtc >= startedAt && p.tsUtc <= endedAt)
  const unavailable = { action: null, affectedFixes: 0, insufficient: true, reason: 'Для восстановления пути нужны два точных замера у разных станций.' }
  if (anchors.length !== 2 || anchors[0].tsUtc !== startedAt || anchors[1].tsUtc !== endedAt)
    return unavailable
  const { matchMetroGap } = await import('@limiteddissolve/track-processing/src/metro-catalog')
  const routes = matchMetroGap(anchors[0], anchors[1])
  if (!routes.length)
    return unavailable
  const describe = (p: ReviewPoint) => ({ activity: p.activity, manual: p.activitySource === 'manual', sensor: p.deviceActivity, confidence: p.deviceActivityConfidence, speedKmh: p.speed == null ? null : Math.round(p.speed * 3.6) })
  await quotaService.checkLlmCreditQuota(userId)
  const completion = await createAiChatRequest({
    system: `Оцени гипотезу о поездке в метро во время паузы GPS. Все варианты уже проверены по станциям и времени. Используй только их индексы.
Проверь длительность, количество перегонов, наличие пересадки и движение до и после. Метка vehicle от телефона возможна и в метро. Ручная метка metro важнее датчика.
Одна близость к станциям не доказывает поездку. При нескольких правдоподобных линиях или слабых данных выбери insufficient. Не придумывай маршрут, названия и замеры.
Верни JSON {"decision":"suggest"|"keep"|"insufficient","index":номер варианта при suggest или null,"reason":"кратко по-русски, до 350 символов"}.`,
    user: JSON.stringify({
      minutes: (endedAt - startedAt) / 60_000,
      before: points.filter(p => p.tsUtc <= startedAt).slice(-4).map(describe),
      after: points.filter(p => p.tsUtc >= endedAt).slice(0, 4).map(describe),
      options: routes.map((r, index) => ({ index, distanceM: r.distanceM, minutes: r.minutes, stops: r.stops, transfer: r.lines.length > 1 })),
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
