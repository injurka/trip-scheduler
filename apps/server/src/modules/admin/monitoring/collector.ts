import type { RuntimeSampler } from './runtime'
import { db } from 'db'
import { adminActionHistory, monitoringIncidents as incidents, monitoringSamples as samples, monitoringSlowOperations as slow } from 'db/monitoring'
import { desc, gte, inArray, isNull, lt, sql } from 'drizzle-orm'
import cron from 'node-cron'
import { measureDbQuery, takeSlowOperations } from '~/lib/db-monitoring'
import { evaluateAlerts, monitoringLock } from './incidents'
import { collectMetrics } from './metrics'
import { createRuntimeSampler } from './runtime'
import { sendAlerts, telegramConfig } from './telegram'

export async function persistSample(now: Date, runtime: RuntimeSampler, ready: boolean) {
  const sampledAt = new Date(Math.floor(now.getTime() / 60000) * 60000)
  let operations: ReturnType<typeof takeSlowOperations> | undefined
  let reading: Awaited<ReturnType<RuntimeSampler['read']>> | undefined
  const result = await measureDbQuery('monitoring', 'transaction', () => db.transaction(async (tx) => {
    await tx.execute(sql`set local statement_timeout = '10s'`)
    const lock = await tx.execute<{ locked: boolean }>(sql`select pg_try_advisory_xact_lock(${monitoringLock}) as locked`)
    if (!lock.rows[0].locked)
      return
    const [previous] = await tx.select({ time: samples.sampledAt }).from(samples).where(gte(samples.sampledAt, sampledAt)).orderBy(desc(samples.sampledAt)).limit(1)
    if (previous)
      return

    reading = await runtime.read()
    operations = takeSlowOperations()
    const current = await tx.select().from(incidents).where(isNull(incidents.recoveredAt))
    const error = current.find(row => row.metric === 'newErrorVisitors')
    const { sample, detail } = await collectMetrics(tx, sampledAt, reading.metrics, error)
    await tx.insert(samples).values(sample)
    if (operations.rows.length)
      await tx.insert(slow).values(operations.rows.map(row => ({ ...row, sampledAt })))
    return evaluateAlerts(tx, current, sample, detail, ready, now)
  })).catch((error) => {
    reading?.restore()
    operations?.restore()
    throw error
  })
  reading?.acknowledge()
  return result ?? []
}

export function pruneMonitoring(now = new Date()) {
  const cutoff = new Date(now.getTime() - 90 * 86400000)
  return measureDbQuery('monitoring', 'transaction', () => db.transaction(async (tx) => {
    const expired = tx.select({ time: samples.sampledAt }).from(samples).where(lt(samples.sampledAt, cutoff)).orderBy(samples.sampledAt).limit(5000)
    await tx.delete(samples).where(inArray(samples.sampledAt, expired))
    await tx.delete(incidents).where(lt(incidents.recoveredAt, cutoff))
    await tx.delete(adminActionHistory).where(lt(adminActionHistory.time, cutoff))
  }))
}

export function startMonitoring(onFailure: () => void) {
  const runtime = createRuntimeSampler()
  const collect = async () => {
    try {
      const config = telegramConfig()
      const pending = await persistSample(new Date(), runtime, Boolean(config))
      if (config && pending.length) {
        const sent = await sendAlerts(config, pending)
        await measureDbQuery('monitoring_incidents', 'update', () => db.update(incidents)
          .set({ delivery: sent ? 'sent' : 'failed' })
          .where(inArray(incidents.id, pending.map(item => item.id))))
      }
    }
    catch {
      onFailure()
    }
  }
  // Leave time after each minute for the asynchronous telemetry writer.
  const collectJob = cron.schedule('5 * * * * *', collect, { noOverlap: true })
  const cleanupJob = cron.schedule('37 * * * *', () => pruneMonitoring().catch(onFailure), { noOverlap: true })
  if (new Date().getSeconds() >= 5)
    void collect()
  return () => {
    runtime.stop()
    collectJob.destroy()
    cleanupJob.destroy()
  }
}
