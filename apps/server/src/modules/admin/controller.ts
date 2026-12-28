import { reportQuerySchema } from '@injurka/trip-contract/admin'
import { TRPCError } from '@trpc/server'
import { db } from 'db'
import { users } from 'db/schema'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { authUtils } from '~/lib/auth.utils'
import { measureDbQuery } from '~/lib/db-monitoring'
import { verifyCredentials } from '../user/credentials'
import { SignInInputSchema } from '../user/user.schemas'
import { readReport } from './reports'

export const adminController = new Hono()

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

adminController.post('/report', async (c) => {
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

  const result = reportQuerySchema.safeParse(await c.req.json().catch(() => null))
  if (!result.success)
    return c.body(null, 400)

  return c.json(await readReport(result.data))
})

adminController.onError((_error, c) => {
  // Drizzle's error text can contain query parameters.
  console.error('Admin request failed')
  return c.json({ error: 'Ошибка сервиса аналитики' }, 500)
})
