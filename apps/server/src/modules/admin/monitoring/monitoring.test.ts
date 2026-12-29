import { alertCooldownMinutes, alertMinRequests, monitoringCommandSchema } from '@injurka/trip-contract/admin'
import { expect, it } from 'bun:test'
import { TelemetryRecorder } from '../../telemetry/recorder'
import { summarizeWeek } from './history'
import { configuredRules, deliveryFor, ruleValue } from './rules'
import { byteRate, networkCounters } from './runtime'
import { sendAlerts, telegramConfig } from './telegram'

const rule = {
  kind: 'saveRule',
  metric: 'errorPercent',
  threshold: 10,
  enabled: true,
  telegram: true,
  revision: 0,
} as const

it('accepts only known commands with bounded thresholds and revisions', () => {
  expect(monitoringCommandSchema.safeParse(rule).success).toBeTrue()
  for (const patch of [
    { threshold: Infinity },
    { threshold: NaN },
    { threshold: 0 },
    { threshold: 101 },
    { metric: 'connectionPercent', threshold: 101 },
    { metric: 'newErrorVisitors', threshold: 2.5 },
    { metric: 'unknown' },
    { revision: -1 },
    { enabled: 'true' },
    { chatId: 'private' },
  ]) {
    expect(monitoringCommandSchema.safeParse({ ...rule, ...patch }).success).toBeFalse()
  }
  expect(monitoringCommandSchema.safeParse({ kind: 'closeIncident', id: 0 }).success).toBeFalse()
  expect(monitoringCommandSchema.safeParse({ kind: 'commentIncident', id: 7, reason: '   ' }).success).toBeFalse()
  expect(monitoringCommandSchema.safeParse({ ...rule, reason: 'я'.repeat(301) }).success).toBeFalse()
})

it('distinguishes queue overflow, failed writes and event replays', async () => {
  const event = { operation: 'page.view', failed: false, source: 'client' } as const
  const recorder = new TelemetryRecorder(async (rows) => {
    if (rows.length === 1)
      throw new Error('test failure')
    return { stored: 1, duplicates: 1 }
  }, true, 2)
  expect(recorder.enqueue([event, event])).toBeTrue()
  expect(recorder.enqueue([event])).toBeFalse()
  await recorder.flush()
  expect(recorder.stats()).toMatchObject({ duplicates: 1, stored: 1, pending: 0, dropped: 1, overflow: 1, writeFailures: 0 })
  expect(recorder.enqueue([event])).toBeTrue()
  await recorder.flush()
  expect(recorder.stats()).toMatchObject({ duplicates: 1, stored: 1, pending: 0, dropped: 2, overflow: 1, writeFailures: 1 })
})

it('counts threshold rises across gaps, starting a new AI budget at UTC midnight', () => {
  const start = Date.UTC(2026, 0, 1, 23, 58)
  const sample = (minute: number, errorPercent: number, requests = alertMinRequests) => ({
    sampledAt: new Date(start + minute * 60000),
    requests,
    errorPercent,
    dailyUsd: 2,
    connections: 3,
    maxConnections: 10,
    p95Ms: 200,
    newErrorVisitors: null,
    dropped: null,
  })
  const week = summarizeWeek([
    sample(0, 10),
    sample(1, 0, 19),
    sample(2, 0, 0),
    sample(3, 10),
    sample(4, 4),
    sample(5, 6),
    sample(6, 2, 1),
  ])
  expect(week.get('errorPercent')).toEqual({
    lastMeasuredAt: sample(5, 6).sampledAt.toISOString(),
    week: { expected: 10080, measured: 4, rises: [[0, 10], [4, 6]] },
  })
  expect(week.get('dailyUsd')?.week.rises).toEqual([[0, 2], [0, 2]])
  expect(week.get('dropped')).toMatchObject({ lastMeasuredAt: null, week: { measured: 0, rises: [] } })
})

it('does not alarm on sparse API traffic or activate Telegram by default', () => {
  const values = {
    requests: alertMinRequests - 1,
    p95Ms: 1200,
    errorPercent: 50,
    connections: 8,
    maxConnections: 10,
    newErrorVisitors: 5,
    dailyUsd: 1.5,
    dropped: 1,
  }
  expect(configuredRules([]).every(item => !item.telegram)).toBeTrue()
  expect(ruleValue('errorPercent', values)).toBeNull()
  expect(ruleValue('p95Ms', values)).toBeNull()
  expect(ruleValue('p95Ms', { ...values, requests: alertMinRequests })).toBe(1200)
  expect(ruleValue('connectionPercent', values)).toBe(80)
  expect(ruleValue('dailyUsd', values)).toBe(1.5)
})

it('requires explicit delivery and suppresses repeated attempts across restarts', () => {
  const now = new Date()
  const saved = { ...rule, lastAttempt: null }
  expect(deliveryFor(saved, now, false)).toBe('off')
  expect(deliveryFor({ ...saved, telegram: false }, now, true)).toBe('off')
  expect(deliveryFor({ ...saved, enabled: false }, now, true)).toBe('off')
  expect(deliveryFor(saved, now, true)).toBe('pending')
  expect(deliveryFor({ ...saved, lastAttempt: now }, now, true)).toBe('suppressed')
  const expired = new Date(now.getTime() - alertCooldownMinutes * 60000)
  expect(deliveryFor({ ...saved, lastAttempt: expired }, now, true)).toBe('pending')
})

it('formats a single Telegram digest containing only alert numbers and fixed labels', async () => {
  const env = {
    ADMIN_TELEGRAM_BOT_TOKEN: `12345678:${'x'.repeat(35)}`,
    ADMIN_TELEGRAM_CHAT_ID: '-1234',
    ADMIN_TELEGRAM_ENABLED: 'true',
  }
  expect(telegramConfig({ ...env, ADMIN_TELEGRAM_ENABLED: '1' })).toBeNull()
  expect(telegramConfig({ ...env, ADMIN_TELEGRAM_BOT_TOKEN: 'bad/path' })).toBeNull()
  expect(telegramConfig({ ...env, ADMIN_TELEGRAM_CHAT_ID: '' })).toBeNull()
  const config = telegramConfig(env)!
  const alert = { ...rule, value: 20, detail: 'secret', operation: 'private' }
  let sent: RequestInit | undefined
  const mock = async (_url: unknown, init?: RequestInit) => {
    sent = init
    return Response.json({ ok: true })
  }
  expect(await sendAlerts(config, [alert, { metric: 'dropped', value: 2, threshold: 1 }], mock)).toBeTrue()
  expect(sent?.redirect).toBe('error')
  const payload = JSON.parse(String(sent?.body))
  expect(payload.chat_id).toBe(env.ADMIN_TELEGRAM_CHAT_ID)
  expect(payload.text).toContain('20 ≥ 10')
  expect(payload.text).toContain('2 ≥ 1')
  expect(payload.text).not.toContain('secret')
  expect(payload.text).not.toContain('private')
  expect(payload.text).not.toContain(config.token)
  const failure = async () => {
    throw new Error(config.token)
  }
  expect(await sendAlerts(config, [alert], failure)).toBeFalse()
})

it('excludes loopback interfaces and reports missing or reset counters as unavailable', () => {
  const contents = [
    'lo: 88 0 0 0 0 0 0 0 88',
    'eth0: 100 0 0 0 0 0 0 0 20 0',
    'eth1: 20 0 0 0 0 0 0 0 10 0',
    'eth2: bad',
  ].join('\n')
  expect(networkCounters(contents)).toEqual({ received: 120, sent: 30 })
  expect(networkCounters('lo: 88 0 0 0 0 0 0 0 88')).toBeNull()
  expect(byteRate(120, undefined, 5000)).toBeNull()
  expect(byteRate(30, 40, 1000)).toBeNull()
  expect(byteRate(120, 20, 2000)).toBe(50)
})
