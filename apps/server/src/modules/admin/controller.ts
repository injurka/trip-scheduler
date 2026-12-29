import type { ReportFreshness } from '@injurka/trip-contract/admin'
import { issueCommandSchema, lookupSchema, monitoringCommandSchema, reportQuerySchema } from '@injurka/trip-contract/admin'
import { TRPCError } from '@trpc/server'
import { db } from 'db'
import { telemetryEvents, users } from 'db/schema'
import { between, desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { authUtils } from '~/lib/auth.utils'
import { measureDbQuery } from '~/lib/db-monitoring'
import { telemetryStats } from '../telemetry/recorder'
import { verifyCredentials } from '../user/credentials'
import { SignInInputSchema } from '../user/user.schemas'
import { setIssue } from './investigation'
import { lookup } from './lookup'
import { readAttention, runMonitoringCommand } from './monitoring'
import { reportPeriod } from './period'
import { readReport } from './reports'

export const adminController = new Hono<{ Variables: { adminId: string } }>()

adminController.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store')
  await next()
})
adminController.use('*', bodyLimit({ maxSize: 8192 }))

// The admin login has a small, process-wide budget. No IP or email is kept.
let attempts = 0
let resetAt = 0
adminController.post('/login', async (c) => {
  if (Date.now() >= resetAt) {
    attempts = 0
    resetAt = Date.now() + 60_000
  }
  if (++attempts > 20)
    return c.body(null, 429)

  const result = SignInInputSchema.strict().safeParse(await c.req.json().catch(() => null))
  if (!result.success)
    return c.body(null, 400)

  try {
    const user = await verifyCredentials(result.data)
    if (user.role !== 'admin')
      return c.body(null, 403)

    const accessToken = await authUtils.generateAdminToken({ id: user.id })
    return c.json({ accessToken, admin: { id: user.id, name: user.name } })
  }
  catch (error) {
    if (error instanceof TRPCError && error.code === 'UNAUTHORIZED')
      return c.body(null, 401)
    throw error
  }
})

adminController.use('*', async (c, next) => {
  const token = c.req.header('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  const payload = token && await authUtils.verifyAdminToken(token)
  if (!payload)
    return c.body(null, 401)

  // Always check the live role, including after a downgrade or account deletion.
  const [user] = await measureDbQuery('users', 'select', () => db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, payload.id)))
  if (user?.role !== 'admin')
    return c.body(null, 403)

  c.set('adminId', payload.id)
  return next()
})

adminController.post('/issue', async (c) => {
  const result = issueCommandSchema.safeParse(await c.req.json().catch(() => null))
  if (!result.success)
    return c.body(null, 400)
  const ok = await setIssue(result.data, c.get('adminId'))
  return c.json({ ok }, ok ? 200 : 409)
})

adminController.post('/monitoring', async (c) => {
  const result = monitoringCommandSchema.safeParse(await c.req.json().catch(() => null))
  if (!result.success)
    return c.body(null, 400)
  const response = await runMonitoringCommand(result.data, c.get('adminId'))
  return c.json(response, response.ok ? 200 : 409)
})

adminController.post('/lookup', async (c) => {
  const result = lookupSchema.safeParse(await c.req.json().catch(() => null))
  if (!result.success)
    return c.body(null, 400)
  return c.json(await lookup(result.data.text))
})

adminController.post('/report', async (c) => {
  const result = reportQuerySchema.safeParse(await c.req.json().catch(() => null))
  if (!result.success)
    return c.body(null, 400)

  const today = new Date().toISOString().slice(0, 10)
  const query = result.data
  if ((query.range && query.range.to > today) || (query.kind === 'overview' && query.compare && query.compare.to > today))
    return c.body(null, 400)
  const { start, end } = reportPeriod(query)
  const cutoff = new Date(Date.now() - telemetryStats().retentionDays * 86400000)
  // Late offline uploads may predate the normal event window. Keep those rows visible.
  const [attention, report, [last], earlier] = await Promise.all([
    readAttention(start, end, query.kind === 'overview'),
    readReport(query),
    // Use the time index across replicas. Offline events may have occurred days before receipt.
    measureDbQuery('telemetry_events', 'select', () => db
      .select({ received: telemetryEvents.createdAt })
      .from(telemetryEvents)
      .orderBy(desc(telemetryEvents.createdAt))
      .limit(1)),
    end < cutoff && !['alerts', 'incidents', 'infrastructure', 'settings', 'system'].includes(query.kind)
      ? measureDbQuery('telemetry_events', 'select', () => db.select({ id: telemetryEvents.id }).from(telemetryEvents).where(between(telemetryEvents.occurredAt, start, end)).limit(1))
      : undefined,
  ])
  const freshness: ReportFreshness = {
    attention,
    telemetryCutoff: cutoff.toISOString(),
    ...(earlier?.length && { earlierEvents: true }),
    generatedAt: new Date().toISOString(),
    lastReceivedAt: last?.received.toISOString() ?? null,
    enabled: telemetryStats().enabled,
  }
  return c.json({ ...report, freshness })
})

adminController.onError((_error, c) => {
  // Drizzle's error text can contain query parameters.
  console.error('Admin request failed')
  return c.json({ error: 'Ошибка сервиса аналитики' }, 500)
})
