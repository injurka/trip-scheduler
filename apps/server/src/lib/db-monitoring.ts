import { slowDbMs } from '@injurka/trip-contract/admin'
import { gte, sql } from 'drizzle-orm'
import { activeSessionsGauge, dbActiveQueriesGauge, dbQueryDurationHistogram, totalTripsGauge, totalUsersGauge } from '~/services/metrics.service'
import { db } from '../../db'
import { refreshTokens, trips, users } from '../../db/schema'

// Keep operation labels only. Never store SQL, parameters or exception text.
const slowOperations = new Map<string, { table: string, operation: string, calls: number, maxMs: number }>()

export function takeSlowOperations() {
  const rows = [...slowOperations.values()]
  slowOperations.clear()
  return {
    rows,
    restore() {
      // Preserve observations made while the transaction was in flight.
      for (const row of rows) {
        const key = `${row.table}.${row.operation}`
        const newer = slowOperations.get(key)
        if (newer) {
          newer.calls += row.calls
          newer.maxMs = Math.max(newer.maxMs, row.maxMs)
        }
        else if (slowOperations.size < 256) {
          slowOperations.set(key, row)
        }
      }
    },
  }
}

/**
 * Обертка для измерения длительности выполнения запроса к базе данных.
 * @param table - Название таблицы (для метки).
 * @param operation - Тип операции (select, insert, update, delete).
 * @param queryFn - Асинхронная функция, выполняющая запрос к БД.
 * @returns Результат выполнения queryFn.
 */
export async function measureDbQuery<T>(
  table: string,
  operation: 'select' | 'insert' | 'update' | 'delete' | 'transaction',
  queryFn: () => Promise<T>,
): Promise<T> {
  dbActiveQueriesGauge.inc()
  const end = dbQueryDurationHistogram.startTimer({ table, operation })
  try {
    const result = await queryFn()
    return result
  }
  finally {
    const durationMs = end() * 1000
    dbActiveQueriesGauge.dec()
    if (durationMs >= slowDbMs && /^[a-z]\w{0,62}$/i.test(table)) {
      const key = `${table}.${operation}`
      const row = slowOperations.get(key)
      if (row) {
        row.calls++
        row.maxMs = Math.max(row.maxMs, durationMs)
      }
      else if (slowOperations.size < 256) {
        slowOperations.set(key, { table, operation, calls: 1, maxMs: durationMs })
      }
    }
  }
}

/**
 * Асинхронная функция для обновления метрик, основанных на данных из БД.
 */
export async function updateDatabaseMetrics() {
  try {
    const [userCountResult] = await db.select({ count: sql<number>`count(*)` }).from(users)
    totalUsersGauge.set(Number(userCountResult.count))

    const [tripCountResult] = await db.select({ count: sql<number>`count(*)` }).from(trips)
    totalTripsGauge.set(Number(tripCountResult.count))

    const [activeTokensResult] = await db
      .select({ count: sql<number>`count(*)` })
      .from(refreshTokens)
      .where(gte(refreshTokens.expiresAt, new Date()))

    activeSessionsGauge.set(Number(activeTokensResult.count))
  }
  catch (error) {
    console.error('❌ Ошибка при обновлении метрик из базы данных:', error)
  }
}
