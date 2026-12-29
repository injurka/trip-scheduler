import type { Context } from 'hono'
import type { OpenApiMeta } from 'trpc-to-openapi'
import { initTRPC, TRPCError } from '@trpc/server'
import { db } from '~/../db'
import { observeTrpc } from '~/modules/telemetry/request'
import { trpcRequestCounter, trpcRequestDurationHistogram } from '~/services/metrics.service'
import { authUtils } from './auth.utils'

export async function createContext(_: unknown, c: Context) {
  const req = c.req
  const token = req.header('authorization')?.split(' ')[1]

  if (!token) {
    return { user: null, db, c }
  }

  const payload = await authUtils.verifyToken(token)
  if (!payload) {
    return { user: null, db, c }
  }

  const user = await db.query.users.findFirst({
    where: (users, { eq }) => eq(users.id, payload.id),
    with: {
      plan: true,
    },
  })

  return { user, db, c }
}

type AppContext = Awaited<ReturnType<typeof createContext>>

// Инициализация tRPC с новым контекстом
const t = initTRPC
  .context<AppContext>()
  .meta<OpenApiMeta>()
  .create({
    errorFormatter({ shape, error }) {
      return {
        ...shape,
        data: {
          ...shape.data,
          code: error.code,
          httpStatus: shape.data.httpStatus,
          stack: process.env.NODE_ENV === 'production' ? undefined : error.stack,
        },
      }
    },
  })

const isAuthed = t.middleware(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Not authenticated' })
  }
  return next({
    ctx: {
      user: ctx.user,
      db: ctx.db,
      c: ctx.c,
    },
  })
})

const isAdmin = t.middleware(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Not authenticated' })
  }
  if (ctx.user.role !== 'admin') {
    throw new TRPCError({ code: 'FORBIDDEN', message: 'Доступ разрешен только администраторам' })
  }
  return next({
    ctx: {
      user: ctx.user,
      db: ctx.db,
      c: ctx.c,
    },
  })
})

// Middleware для сбора метрик
const metricsMiddleware = t.middleware(async ({ path, type, ctx, next }) => {
  const start = performance.now()
  const result = await next()
  const durationMs = performance.now() - start

  const status = result.ok ? 'success' : 'error'

  trpcRequestDurationHistogram.observe({ path, type, status }, durationMs / 1000)
  trpcRequestCounter.inc({ path, type, status })

  // The account comes exclusively from a successful server response, never from a guest header.
  const login = result.ok && (path === 'user.signIn' || path === 'user.verifyEmail') ? result.data : null
  const linkedUserId = login && typeof login === 'object' && 'user' in login
    && login.user && typeof login.user === 'object' && 'id' in login.user && typeof login.user.id === 'string'
    ? login.user.id
    : undefined
  observeTrpc(ctx.c, ctx.user?.id, path, durationMs, result.ok ? undefined : result.error, undefined, linkedUserId)

  return result
})

// Экспорт роутеров и процедур
export const router = t.router
export const mergeRouters = t.mergeRouters
export const publicProcedure = t.procedure.use(metricsMiddleware)
export const protectedProcedure = publicProcedure.use(isAuthed)
export const adminProcedure = publicProcedure.use(isAdmin)

// Вспомогательная функция для создания tRPC ошибок
export function createTRPCError(code: 'NOT_FOUND' | 'BAD_REQUEST' | 'INTERNAL_SERVER_ERROR' | 'CONFLICT' | 'UNAUTHORIZED' | 'FORBIDDEN', message: string) {
  throw new TRPCError({
    code,
    message,
  })
}

export { t }
