import type { Context } from 'hono'
import { TRPCError } from '@trpc/server'
import { eq } from 'drizzle-orm'
import { sign, verify } from 'hono/jwt'
import { db } from '~/../db'
import { refreshTokens, users } from '~/../db/schema'

interface AccessTokenPayload {
  id: string
  email: string | null
}

interface OAuthStatePayload {
  purpose: 'oauth'
  clientState: string
  linkUserId: string | null
  exp: number
}

// Время жизни токенов в секундах
const ACCESS_TOKEN_EXPIRY = 60 * 15 * 24 * 1 // 1 день
const ADMIN_TOKEN_EXPIRY = 60 * 60
const REFRESH_TOKEN_EXPIRY = 60 * 60 * 24 * 14 // 14 дней

const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'test' ? 'test-secret-key-123456789' : '')
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET не определен в переменных окружения. Это критическая ошибка.')
}

/**
 * Утилиты для работы с паролями.
 */
export const passwordUtils = {
  hash: async (password: string) => await Bun.password.hash(password),
  verify: async (password: string, hash: string) => await Bun.password.verify(password, hash),
}

async function generateAccessToken(user: AccessTokenPayload): Promise<string> {
  const accessTokenPayload = { id: user.id, email: user.email ?? null }
  return sign(
    { ...accessTokenPayload, exp: Math.floor(Date.now() / 1000) + ACCESS_TOKEN_EXPIRY },
    JWT_SECRET,
    'HS256',
  )
}

async function generateAdminToken({ id }: { id: string }): Promise<string> {
  return sign(
    { id, purpose: 'admin', exp: Math.floor(Date.now() / 1000) + ADMIN_TOKEN_EXPIRY },
    JWT_SECRET,
    'HS256',
  )
}

async function verifyAdminToken(token: string): Promise<{ id: string } | null> {
  try {
    const payload = await verify(token, JWT_SECRET, 'HS256')
    if (payload.purpose !== 'admin' || typeof payload.id !== 'string' || typeof payload.exp !== 'number')
      return null

    return { id: payload.id }
  }
  catch {
    return null
  }
}

async function generateTokens(user: AccessTokenPayload) {
  const accessToken = await generateAccessToken(user)

  // Создаем Refresh Token (уникальная строка)
  const refreshToken = crypto.randomUUID()
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY * 1000)

  // Сохраняем Refresh Token в БД
  await db.insert(refreshTokens).values({
    token: refreshToken,
    userId: user.id,
    expiresAt,
  })

  return { accessToken, refreshToken }
}

/**
 * Обновляет пару токенов, используя refresh token.
 * Применяет стратегию ротации refresh токенов для повышения безопасности.
 * @param token - Строка refresh token.
 * @returns Новую пару токенов { accessToken: string, refreshToken: string }.
 */
async function refreshUserTokens(token: string) {
  // 1. Ищем токен в БД
  const storedToken = await db.query.refreshTokens.findFirst({
    where: eq(refreshTokens.token, token),
  })

  // 2. Валидация токена
  if (!storedToken || storedToken.expiresAt < new Date()) {
    // Если токен не найден или истек, удаляем все токены этого пользователя для безопасности
    if (storedToken) {
      await db.delete(refreshTokens).where(eq(refreshTokens.userId, storedToken.userId))
    }
    throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Невалидный или истекший refresh-токен.' })
  }

  // 3. Ротация: Удаляем старый токен сразу после использования
  await db.delete(refreshTokens).where(eq(refreshTokens.id, storedToken.id))

  // 4. Находим пользователя, чтобы сгенерировать новый токен
  const user = await db.query.users.findFirst({
    where: eq(users.id, storedToken.userId),
  })

  if (!user) {
    throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Пользователь для токена не найден.' })
  }

  // 5. Генерируем и возвращаем новую пару токенов
  return generateTokens(user)
}

/**
 * Проверяет (декодирует) access token.
 * @param token - Строка access token.
 * @returns Полезную нагрузку токена или null, если токен невалиден.
 */
async function verifyAccessToken(token: string): Promise<AccessTokenPayload | null> {
  try {
    const payload = await verify(token, JWT_SECRET, 'HS256')

    if (payload.purpose !== undefined || typeof payload.id !== 'string' || typeof payload.exp !== 'number'
      || !(typeof payload.email === 'string' || payload.email === null)) {
      return null
    }

    return { id: payload.id, email: payload.email }
  }
  catch {
    // Hono may include the raw token in JWT verification errors.
    return null
  }
}

async function createOAuthState(clientState: string, linkUserId: string | null): Promise<string> {
  return sign(
    {
      purpose: 'oauth',
      clientState,
      linkUserId,
      exp: Math.floor(Date.now() / 1000) + 10 * 60,
    },
    JWT_SECRET,
    'HS256',
  )
}

async function verifyOAuthState(token: string): Promise<OAuthStatePayload | null> {
  try {
    const payload = await verify(token, JWT_SECRET, 'HS256')

    if (
      payload.purpose !== 'oauth'
      || typeof payload.clientState !== 'string'
      || !(typeof payload.linkUserId === 'string' || payload.linkUserId === null)
    ) {
      return null
    }

    return payload as unknown as OAuthStatePayload
  }
  catch {
    return null
  }
}

/**
 * Проверяет токен и возвращает полный объект пользователя из БД.
 * @param token - Строка access token.
 * @returns Полный объект пользователя или null.
 */
async function getUserFromToken(token: string | undefined) {
  if (!token) {
    return null
  }
  const payload = await verifyAccessToken(token)
  if (!payload) {
    return null
  }
  const user = await db.query.users.findFirst({
    where: eq(users.id, payload.id),
    with: {
      plan: true,
    },
  })
  return user || null
}

/**
 * Аннулирует все refresh токены для конкретного пользователя (используется при выходе).
 * @param userId - ID пользователя.
 */
async function invalidateUserTokens(userId: string) {
  await db.delete(refreshTokens).where(eq(refreshTokens.userId, userId))
  const { revokeNativeTracking } = await import('~/modules/tracking/native-sync')
  await revokeNativeTracking(userId)
}

async function getRequestUser(c: Context) {
  const user = await getUserFromToken(c.req.header('authorization')?.split(' ')[1])
  if (user)
    c.set('authenticatedUserId', user.id)
  return user
}

export const authUtils = {
  getRequestUser,
  generateAccessToken,
  generateAdminToken,
  verifyAdminToken,
  passwords: passwordUtils,
  generateTokens,
  refreshTokens: refreshUserTokens,
  invalidateTokens: invalidateUserTokens,
  verifyToken: verifyAccessToken,
  createOAuthState,
  verifyOAuthState,
  getUserFromToken,
}
