import type { MonitoringCommand } from '@injurka/trip-contract/admin'
import type { monitoringSamples } from 'db/monitoring'
import type { Transaction } from './metrics'
import { db } from 'db'
import { adminActionHistory, monitoringIncidents as incidents, monitoringRules as rules } from 'db/monitoring'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { measureDbQuery } from '~/lib/db-monitoring'
import { configuredRules, deliveryFor, ruleValue } from './rules'

type StoredIncident = typeof incidents.$inferSelect
type Sample = typeof monitoringSamples.$inferSelect

async function recover(tx: Transaction, incident: StoredIncident, now: Date, reason: 'disabled' | 'recovery') {
  await tx.update(incidents).set({
    closedAt: incident.closedAt ?? now,
    closedBy: incident.closedBy ?? reason,
    recoveredAt: now,
    endedBy: reason,
  }).where(eq(incidents.id, incident.id))
}

export async function evaluateAlerts(tx: Transaction, current: StoredIncident[], sample: Sample, detail: string | null, ready: boolean, now: Date) {
  const configured = configuredRules(await tx.select().from(rules))
  const pending = []
  for (const rule of configured) {
    const { metric, threshold } = rule
    const incident = current.find(row => row.metric === metric)
    const value = ruleValue(metric, sample)
    // Not enough requests to evaluate a rule is not evidence of recovery.
    if (rule.enabled && value === null)
      continue

    // A different new error and a new UTC billing day are separate breaches.
    const different = incident && (
      (metric === 'newErrorVisitors' && detail !== incident.detail)
      || (metric === 'dailyUsd' && incident.openedAt.toISOString().slice(0, 10) !== sample.sampledAt.toISOString().slice(0, 10))
    )
    const triggered = rule.enabled && value !== null && value >= threshold
    if (incident && (different || !triggered))
      await recover(tx, incident, now, rule.enabled ? 'recovery' : 'disabled')
    if (!triggered)
      continue
    if (incident && !different) {
      // Continue measuring the breach even after a manual close muted notifications.
      await tx.update(incidents).set({
        value,
        peak: Math.max(incident.peak, value),
        lastSeen: now,
      }).where(eq(incidents.id, incident.id))
      continue
    }

    const delivery = deliveryFor(rule, now, ready)
    const [opened] = await tx.insert(incidents).values({
      metric,
      threshold,
      value,
      peak: value,
      detail: metric === 'newErrorVisitors' ? detail : null,
      openedAt: now,
      lastSeen: now,
      delivery,
    }).returning({ id: incidents.id })
    if (delivery === 'pending') {
      // Reserve before any network call, even on a failed delivery or restart.
      await tx.update(rules).set({ lastAttempt: now }).where(eq(rules.metric, metric))
      pending.push({ id: opened.id, metric, value, threshold })
    }
  }
  return pending
}

// Serialize only this small set of monitoring mutations across API replicas.
export const monitoringLock = sql`hashtext('trip-scheduler.admin.monitoring')`

export function runMonitoringCommand(command: MonitoringCommand, adminId: string) {
  return measureDbQuery('monitoring', 'transaction', () => db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${monitoringLock})`)
    const now = new Date()
    if (command.kind !== 'saveRule') {
      const { id, kind } = command
      const [incident] = await tx.select().from(incidents).where(eq(incidents.id, id))
      if (!incident || (kind !== 'commentIncident' && incident.closedAt) || (kind === 'takeIncident' && incident.assignedToId))
        return { ok: false }
      if (kind === 'closeIncident')
        await tx.update(incidents).set({ closedAt: now, closedBy: 'admin', closedById: adminId }).where(eq(incidents.id, id))
      if (kind === 'takeIncident')
        await tx.update(incidents).set({ assignedToId: adminId }).where(eq(incidents.id, id))
      await tx.insert(adminActionHistory).values({
        adminId,
        time: now,
        change: { kind, id, metric: incident.metric },
        reason: 'reason' in command ? command.reason : undefined,
      })
      return { ok: true }
    }

    const { metric, threshold, enabled, telegram, revision } = command
    const previous = configuredRules(await tx.select().from(rules)).find(rule => rule.metric === metric)!
    const values = { metric, threshold, enabled, telegram, revision: revision + 1, updatedAt: now, updatedBy: adminId }
    const result = revision === 0
      ? await tx.insert(rules).values(values).onConflictDoNothing()
      : await tx.update(rules).set(values).where(and(eq(rules.metric, metric), eq(rules.revision, revision)))
    if (result.rowCount !== 1)
      return { ok: false }
    await tx.insert(adminActionHistory).values({
      adminId,
      time: now,
      change: {
        kind: 'rule',
        metric,
        before: { enabled: previous.enabled, telegram: previous.telegram, threshold: previous.threshold },
        after: { enabled, telegram, threshold },
      },
      reason: command.reason,
    })
    if (!enabled) {
      const [incident] = await tx.select().from(incidents).where(and(eq(incidents.metric, metric), isNull(incidents.recoveredAt)))
      if (incident)
        await recover(tx, incident, now, 'disabled')
    }
    return { ok: true }
  }))
}
