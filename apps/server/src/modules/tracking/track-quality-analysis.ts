import { annotateTrackPoints, applyActivityCorrections, applyTrackGeometryCorrections, blocksMetroRoute, buildTrackIssueAiContext, calendarDayBounds, canExcludeReviewFix, explainTrackGeometry, hasAcceptableTrackPointAccuracy, inspectTrackGeometry, isRecordingBreak, isTrackBreak, maxMetroPauseMs, processDayTrack, recordingQuality, trackGeometryActions, trackGeometryContextMs } from '@limiteddissolve/track-processing'
import { TRPCError } from '@trpc/server'
import { db } from 'db'
import { trackActivityCorrections, trackPoints } from 'db/schema'
import { and, eq, gte, lte } from 'drizzle-orm'
import { z } from 'zod'
import { measureDbQuery } from '~/lib/db-monitoring'
import { AI_MODELS, createAiChatRequest, DEFAULT_AI_MODEL } from '~/lib/llm'
import { llmUsageRepository } from '~/repositories/llm-usage.repository'
import { quotaService } from '~/services/quota.service'
import { analyzeMetroPause } from './metro-analysis'
import { GetTrackDayInputSchema, TrackActivityTypeSchema } from './tracking.schemas'

export const TrackQualityAnalysisInput = GetTrackDayInputSchema.extend({
  metroGap: z.boolean().optional(),
  tripId: z.string().uuid().optional(),
  sessionId: z.string().min(4).max(64),
  startedAt: z.number().int().positive(),
  endedAt: z.number().int().positive(),
}).refine(input => input.endedAt >= input.startedAt && input.endedAt - input.startedAt <= (input.metroGap ? maxMetroPauseMs : 300_000))

export const TrackQualityAnalysisOutput = z.object({
  action: z.enum(trackGeometryActions).nullable(),
  reason: z.string(),
  insufficient: z.boolean().optional(),
  metroRouteKey: z.string().optional(),
  affectedFixes: z.number().int().nonnegative(),
  excludedTimestamps: z.array(z.number().int().positive()).optional(),
  suggestedActivity: TrackActivityTypeSchema.nullable().optional(),
})

const ModelDecision = z.object({
  decision: z.enum(['suggest', 'keep', 'insufficient']),
  reason: z.string().trim().min(1).max(400),
})

const ComplexIssueDecision = z.object({
  decision: z.enum(['exclude_points', 'set_activity', 'both', 'keep', 'insufficient']),
  excludeOffsets: z.array(z.number().int().nonnegative()).max(40).optional(),
  suggestedActivity: TrackActivityTypeSchema.nullable().optional(),
  reason: z.string().trim().min(1).max(400),
})

async function recordCompletionUsage(
  userId: string,
  completion: Awaited<ReturnType<typeof createAiChatRequest>>,
) {
  if (!completion.usage)
    return
  const model = AI_MODELS.find(id => completion.model?.includes(id)) ?? DEFAULT_AI_MODEL
  const { prompt_tokens: inputTokens, completion_tokens: outputTokens } = completion.usage
  await quotaService.deductLlmCredits(userId, model, inputTokens, outputTokens)
  await llmUsageRepository.create({ userId, model, operation: 'trackQualityAnalysis', inputTokens, outputTokens })
}

export async function analyzeTrackQuality(userId: string, ownerId: string, input: z.infer<typeof TrackQualityAnalysisInput>) {
  const { from, to } = calendarDayBounds(input.dayUtc, input.timeZone)
  const { startedAt, endedAt } = input
  // Look far enough beyond a stop to distinguish lines sharing a station.
  const contextMs = input.metroGap ? 5 * 60_000 : trackGeometryContextMs
  const start = new Date(Math.max(from.getTime(), startedAt - contextMs))
  const end = new Date(Math.min(to.getTime() - 1, endedAt + contextMs))
  const [context, saved] = await Promise.all([
    measureDbQuery('track_points', 'select', () => db.select().from(trackPoints).where(and(
      eq(trackPoints.userId, ownerId),
      input.metroGap ? undefined : eq(trackPoints.sessionId, input.sessionId),
      gte(trackPoints.tsUtc, start),
      lte(trackPoints.tsUtc, end),
    )).orderBy(trackPoints.tsUtc)),
    measureDbQuery('track_activity_corrections', 'select', () => db.select().from(trackActivityCorrections).where(and(
      eq(trackActivityCorrections.userId, ownerId),
      eq(trackActivityCorrections.sessionId, input.sessionId),
      lte(trackActivityCorrections.startedAt, end),
      gte(trackActivityCorrections.endedAt, start),
    )).orderBy(trackActivityCorrections.createdAt)),
  ])
  const corrections = saved.map(c => ({ ...c, startedAt: c.startedAt.getTime(), endedAt: c.endedAt.getTime(), createdAt: c.createdAt.getTime() }))
  if (corrections.some(c => input.metroGap
    ? blocksMetroRoute(c, input) || (c.metroRoute && c.startedAt === startedAt && c.endedAt === endedAt)
    : c.startedAt <= endedAt && c.endedAt >= startedAt)) {
    return { action: null, reason: 'Для этого участка уже сохранена правка.', affectedFixes: 0 }
  }

  const raw = context.filter(hasAcceptableTrackPointAccuracy).map(p => ({ ...p, tsUtc: p.tsUtc.getTime() }))
  const effective = applyTrackGeometryCorrections(raw, corrections)
  const segments = applyActivityCorrections(processDayTrack(effective), corrections, effective)
  if (input.metroGap)
    return analyzeMetroPause(userId, annotateTrackPoints(raw, segments, corrections), input, corrections, recordCompletionUsage)
  const annotated = annotateTrackPoints(effective, segments, corrections)

  // Do not classify an entire outage as a continuous run of "unknown" fixes.
  const jumps = new Set(recordingQuality(annotated).issues.filter(i => i.positionJump).map(i => i.endedAt))
  const separated = (a: typeof annotated[number], b: typeof annotated[number]) => isRecordingBreak(a, b) || jumps.has(b.tsUtc)
  const first = annotated.findIndex(p => p.tsUtc >= startedAt)
  const last = annotated.findLastIndex(p => p.tsUtc <= endedAt)
  if (first < 0 || last < first || annotated.slice(first + 1, last + 1).some((p, i) => separated(annotated[first + i], p)))
    return { action: null, insufficient: true, affectedFixes: 0, reason: 'Не хватает непрерывных замеров на этом участке.' }
  let lo = first
  let hi = last
  while (lo > 0 && !separated(annotated[lo - 1], annotated[lo]))
    lo--
  while (hi + 1 < annotated.length && !separated(annotated[hi], annotated[hi + 1]))
    hi++
  const fixes = annotated.slice(lo, hi + 1)
  const candidate = inspectTrackGeometry(fixes, startedAt, endedAt)

  if (candidate) {
    await quotaService.checkLlmCreditQuota(userId)
    const completion = await createAiChatRequest({
      system: `
Проверь предложенную правку GPS-трека по переданным замерам.
exclude-spike исключает одиночный или короткий выброс между двумя надёжными точками.
collapse-drift переносит неточные точки остановки к надёжной точке перед ней.
smooth-drift сглаживает боковое отклонение неточных точек по отрезку между более точными замерами.
Для smooth-drift движение ожидаемо. Знак lateralM показывает, с какой стороны от направления между опорными точками был замер.
Воздержись, если наблюдения указывают на реальный поворот, остановку при smooth-drift или если данных недостаточно.
Верни JSON с полями decision (suggest, keep или insufficient) и reason (понятное объяснение по-русски для пользователя, до 400 символов).
Не выдумывай места, события и измерения.
      `.trim(),
      user: JSON.stringify({ action: candidate.action, ...candidate.evidence }),
    }, {
      model: DEFAULT_AI_MODEL,
      temperature: 0,
      max_tokens: 512,
      response_format: { type: 'json_object' },
    })

    await recordCompletionUsage(userId, completion)
    const result = parseDecision(completion.choices[0]?.message.content)
    return {
      action: result.decision === 'suggest' ? candidate.action : null,
      insufficient: result.decision === 'insufficient',
      reason: result.reason,
      affectedFixes: result.decision === 'suggest' ? candidate.affected.length : 0,
    }
  }

  const aiContext = buildTrackIssueAiContext(fixes, startedAt, endedAt)
  if (!aiContext || aiContext.samples.length < 3) {
    return {
      action: null,
      insufficient: true,
      reason: explainTrackGeometry(fixes, startedAt, endedAt),
      affectedFixes: 0,
    }
  }

  await quotaService.checkLlmCreditQuota(userId)
  const payloadSamples = aiContext.samples.map(({ source: _source, ...rest }) => rest)
  const completion = await createAiChatRequest({
    system: `
Ты анализируешь проблемный участок GPS-маршрута по относительным координатам в метрах (dxM — восток, dyM — север от первой точки окна), точности (accuracyM), скорости (speedKmh) и сигналу датчика телефона (deviceActivity).
Точки с inIssueWindow=true относятся к проверяемому проблемному участку, остальные — соседний контекст до и после него.
Твоя задача — нормализовать участок, если на нём есть явные GPS-выбросы (резкие отскоки в сторону/назад при плохой точности, ложные прыжки во время покоя) или сбой определения типа транспорта (например, activity="unknown" или противоречие между скоростью, траекторией, prevActivity/nextActivity и датчиком).
Правила:
1. Если внутри inIssueWindow=true есть конкретные выбивающиеся из траектории точки-выбросы (но при удалении всех точек не пропадёт весь реальный поворот маршрута), укажи их offset в массиве excludeOffsets и выбери decision="exclude_points" (или "both", если также нужно уточнить активность). Сохраняй надёжные опорные точки и реальные повороты. Никогда не исключай все точки участка, точки с inIssueWindow=false или ручными правками.
2. Если на участке неверно определена или не распознана активность (activity="unknown" либо явный конфликт сигналов), укажи правильный тип в suggestedActivity (walk, bike, bus, vehicle, rail, metro, moto, still) и decision="set_activity" (или "both").
Метка manual означает исправление пользователя. Предлагай metro только между подтверждёнными участками метро при согласованном движении. Датчик vehicle не отличает автомобиль от метро.
3. Если точки идут последовательно и правдоподобно вдоль маршрута несмотря на сниженную точность, или данных слишком мало — верни decision="keep" или "insufficient".
Верни строго JSON: { "decision": "exclude_points" | "set_activity" | "both" | "keep" | "insufficient", "excludeOffsets": number[], "suggestedActivity": string | null, "reason": "краткое и понятное пользователю объяснение на русском (до 350 символов)" }.
Не выдумывай названия улиц или мест.
    `.trim(),
    user: JSON.stringify({
      durationSeconds: aiContext.durationSeconds,
      totalSpanM: aiContext.totalSpanM,
      prevActivity: aiContext.prevActivity,
      nextActivity: aiContext.nextActivity,
      samples: payloadSamples,
    }),
  }, {
    model: DEFAULT_AI_MODEL,
    temperature: 0,
    max_tokens: 600,
    response_format: { type: 'json_object' },
  })

  await recordCompletionUsage(userId, completion)
  const complex = parseComplexDecision(completion.choices[0]?.message.content)

  const tsCounts = new Map<number, number>()
  for (const f of fixes)
    tsCounts.set(f.tsUtc, (tsCounts.get(f.tsUtc) ?? 0) + 1)

  const validExcludedTimestamps = (complex.decision === 'exclude_points' || complex.decision === 'both')
    ? Array.from(new Set(
        (complex.excludeOffsets ?? [])
          .map(offset => aiContext.samples.find(s => s.offset === offset && s.inIssueWindow)?.source.tsUtc)
          .filter((ts): ts is number => ts !== undefined && tsCounts.get(ts) === 1),
      )).sort((a, b) => a - b)
    : []

  const excluded = new Set(validExcludedTimestamps)
  const issueFixes = fixes.filter(p => p.tsUtc >= startedAt && p.tsUtc <= endedAt)
  const kept = fixes.filter(p => !excluded.has(p.tsUtc))
  const unsafe = excluded.size >= issueFixes.length
    || excluded.size > Math.max(1, Math.floor(issueFixes.length / 2))
    || !kept.length || kept[0] !== fixes[0] || kept.at(-1) !== fixes.at(-1)
    || kept.some((p, i) => i > 0 && isTrackBreak(kept[i - 1], p))
    || fixes.some(p => excluded.has(p.tsUtc) && (p.activitySource === 'manual' || !canExcludeReviewFix(p)))
  if ((complex.decision === 'exclude_points' || complex.decision === 'both')
    && (!excluded.size || unsafe || excluded.size !== new Set(complex.excludeOffsets).size)) {
    return { action: null, insufficient: true, affectedFixes: 0, reason: 'Предложение затрагивает надёжные замеры или оставляет пробел. Проверьте участок вручную.' }
  }

  const suggestedActivity = (complex.decision === 'set_activity' || complex.decision === 'both') && complex.suggestedActivity && complex.suggestedActivity !== 'unknown'
    ? complex.suggestedActivity
    : null

  if (suggestedActivity && (!['walk', 'bike', 'vehicle', 'rail', 'metro', 'bus', 'moto', 'still'].includes(suggestedActivity)
    || (suggestedActivity === 'metro' && (aiContext.prevActivity !== 'metro' || aiContext.nextActivity !== 'metro')))) {
    return { action: null, insufficient: true, affectedFixes: 0, reason: 'Недостаточно подтверждений для предложенного транспорта.' }
  }

  if (validExcludedTimestamps.length > 0) {
    return {
      action: 'exclude-manual' as const,
      excludedTimestamps: validExcludedTimestamps,
      suggestedActivity,
      reason: complex.reason,
      affectedFixes: validExcludedTimestamps.length,
    }
  }

  if (suggestedActivity) {
    const issueCount = issueFixes.length
    return {
      action: null,
      suggestedActivity,
      reason: complex.reason,
      affectedFixes: issueCount,
    }
  }

  return {
    action: null,
    reason: complex.reason,
    insufficient: complex.decision !== 'keep',
    affectedFixes: 0,
  }
}

function parseDecision(content: string | null | undefined) {
  try {
    return ModelDecision.parse(JSON.parse(content ?? ''))
  }
  catch {
    throw new TRPCError({ code: 'BAD_GATEWAY', message: 'ИИ не вернул корректный результат. Попробуйте ещё раз.' })
  }
}

function parseComplexDecision(content: string | null | undefined) {
  try {
    return ComplexIssueDecision.parse(JSON.parse(content ?? ''))
  }
  catch {
    throw new TRPCError({ code: 'BAD_GATEWAY', message: 'ИИ не вернул корректный результат. Попробуйте ещё раз.' })
  }
}
