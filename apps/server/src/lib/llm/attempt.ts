import { db } from 'db'
import { aiAttempts } from 'db/schema'
import { measureDbQuery } from '~/lib/db-monitoring'

type Attempt = typeof aiAttempts.$inferInsert

export function providerErrorCode(error: unknown) {
  if (error && typeof error === 'object' && 'status' in error) {
    const status = error.status
    if (typeof status === 'number' && Number.isInteger(status) && status >= 400 && status < 600)
      return `HTTP_${status}`
  }
  if (error instanceof Error) {
    if (error.name === 'APIConnectionTimeoutError' || error.name === 'TimeoutError')
      return 'TIMEOUT'
    if (error.name === 'APIConnectionError')
      return 'CONNECTION'
  }
  return 'OTHER'
}

export function recordAttempt(model: string, kind: Attempt['kind'], started: number, errorCode: string | null) {
  if (process.env.TELEMETRY_ENABLED === 'false')
    return

  const durationMs = Math.max(0, Math.round(performance.now() - started))
  // Provider results and fallbacks must not wait on a metrics write.
  void measureDbQuery('ai_attempts', 'insert', () =>
    db.insert(aiAttempts).values({ model, kind, durationMs, errorCode, createdAt: new Date() }))
    .catch(() => console.warn('[LLM] Не удалось сохранить метрику вызова модели'))
}
