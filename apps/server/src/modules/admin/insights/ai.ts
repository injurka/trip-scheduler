import type { AiReport } from '@injurka/trip-contract/admin'
import type { Read } from './shared'
import { aiAttempts as a, llmModels as models, llmTokenUsage as usage } from 'db/schema'
import { and, between, count, countDistinct, desc, eq, isNotNull, max, sql } from 'drizzle-orm'
import { countWhere, dateKey, dayMs, iso, midnight, readInsights } from './shared'

const price = sql`(${usage.inputTokens} * ${models.costPerMillionInputTokens}::numeric
  + ${usage.outputTokens} * ${models.costPerMillionOutputTokens}::numeric) / 1000000`
const estimatedUsd = sql`coalesce(sum(${price}), 0)`.mapWith(Number)
const rates = eq(usage.model, models.id)
const cost = {
  requests: count(),
  users: countDistinct(usage.userId),
  inputTokens: sql`coalesce(sum(${usage.inputTokens}), 0)`.mapWith(Number),
  outputTokens: sql`coalesce(sum(${usage.outputTokens}), 0)`.mapWith(Number),
  estimatedUsd,
}

const attempts = {
  attempts: count(),
  errors: count(a.errorCode),
  fallback: countWhere(eq(a.kind, 'fallback')),
  retry: countWhere(eq(a.kind, 'retry')),
  repair: countWhere(eq(a.kind, 'repair')),
  averageMs: sql<number | null>`avg(${a.durationMs})::float8`,
  p95: sql<number | null>`percentile_disc(0.95) within group (order by ${a.durationMs})`,
}

async function spending(tx: Read, now: Date) {
  const today = midnight(now)
  const monday = new Date(today.getTime() - (today.getUTCDay() + 6) % 7 * dayMs)
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
  const since = (date: Date) => sql`coalesce(sum(${price})
    filter (where ${usage.createdAt} >= ${iso(date)}::timestamptz), 0)`.mapWith(Number)
  const [row] = await tx.select({
    todayUsd: since(today),
    weekUsd: since(monday),
    monthUsd: since(month),
  }).from(usage).innerJoin(models, rates).where(between(usage.createdAt, monday < month ? monday : month, now))
  const elapsed = now.getTime() - month.getTime()
  return {
    ...row,
    asOf: iso(now),
    forecastUsd: elapsed ? row.monthUsd * (next.getTime() - month.getTime()) / elapsed : null,
  }
}

export function getAiReport(start: Date, end: Date): Promise<AiReport> {
  return readInsights('ai', async (tx) => {
    const range = between(usage.createdAt, start, end)
    const [totals] = await tx.select(cost).from(usage).innerJoin(models, rates).where(range)
    const byModel = await tx.select({ model: usage.model, ...cost }).from(usage).innerJoin(models, rates).where(range).groupBy(usage.model).orderBy(desc(estimatedUsd), usage.model)
    const features = await tx.select({ operation: usage.operation, ...cost }).from(usage).innerJoin(models, rates).where(range).groupBy(usage.operation).orderBy(desc(estimatedUsd), usage.operation)

    const day = sql<string>`to_char(${usage.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`
    const rows = await tx.select({ date: day, requests: count(), estimatedUsd }).from(usage).innerJoin(models, rates).where(range).groupBy(day)
    const days = new Map(rows.map(row => [row.date, row]))
    const trend = []
    for (let t = midnight(start).getTime(); t <= end.getTime(); t += dayMs) {
      const date = dateKey(new Date(t))
      trend.push(days.get(date) ?? { date, estimatedUsd: 0, requests: 0 })
    }

    const window = between(a.createdAt, start, end)
    const [provider] = await tx.select(attempts).from(a).where(window)
    const providerModels = await tx.select({ model: a.model, ...attempts }).from(a).where(window).groupBy(a.model).orderBy(desc(count()), a.model)
    const failures = await tx.select({
      model: a.model,
      errorCode: sql<string>`${a.errorCode}`,
      hits: count(),
      lastSeen: max(a.createdAt).mapWith(iso),
    }).from(a).where(and(window, isNotNull(a.errorCode))).groupBy(a.model, a.errorCode).orderBy(desc(count()), desc(max(a.createdAt))).limit(50)

    return {
      kind: 'ai',
      current: await spending(tx, new Date()),
      totals,
      models: byModel,
      features,
      trend,
      provider,
      providerModels,
      failures,
    }
  })
}
