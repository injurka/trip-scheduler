import type { AlertsReport, IncidentsReport, InfrastructureReport, MonitoringCommand } from '@injurka/trip-contract/admin'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const time = '2026-10-10T03:00:00.000Z'
async function openReport(page: Page, report: AlertsReport | IncidentsReport | InfrastructureReport) {
  const commands: MonitoringCommand[] = []
  await page.route('**/api/admin/login', route => route.fulfill({
    json: { admin: { id: 'test-admin', name: 'Администратор' }, accessToken: 'test-token' },
  }))
  await page.route('**/api/admin/report', route => route.fulfill({ json: report }))
  await page.route('**/api/admin/monitoring', (route) => {
    const command: MonitoringCommand = route.request().postDataJSON()
    commands.push(command)
    if (command.kind === 'saveRule' && report.kind === 'alerts') {
      report.rules[0].revision++
      report.rules[0].threshold = command.threshold
    }
    if (command.kind === 'closeIncident' && report.kind === 'incidents') {
      report.items[0].closedBy = 'admin'
      report.items[0].closedAt = time
      report.active = 0
      report.closed = 1
    }
    return route.fulfill({ json: { ok: true } })
  })
  await page.goto(`#${report.kind}`)
  await page.getByLabel('Электронная почта').fill('admin@example.invalid')
  await page.getByLabel('Пароль', { exact: true }).fill('test')
  await page.getByRole('button', { name: 'Войти' }).click()
  return commands
}

test('checks a decimal threshold locally, then saves exactly one revised rule', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  const commands = await openReport(page, {
    kind: 'alerts',
    sampledAt: new Date().toISOString(),
    telegramReady: false,
    rules: [{
      metric: 'errorPercent',
      threshold: 10,
      value: 7,
      enabled: true,
      telegram: false,
      active: 0,
      incidents: 0,
      revision: 1,
      updatedAt: null,
    }],
  })
  const threshold = page.getByLabel('Ошибки API · порог, %')
  const save = page.getByRole('button', { name: 'Сохранить', exact: true })
  await expect(page.getByRole('switch', { name: 'Ошибки API · Telegram' })).toBeDisabled()
  await threshold.fill('101')
  await expect(save).toBeDisabled()
  await threshold.fill('5,5')
  await page.getByRole('button', { name: 'Проверить', exact: true }).click()
  await expect(page.getByText('Порог достигнут.', { exact: false })).toBeVisible()
  expect(commands).toHaveLength(0)
  await save.click()
  await expect(threshold).toHaveValue('5.5')
  expect(commands).toEqual([{ kind: 'saveRule', metric: 'errorPercent', enabled: true, telegram: false, threshold: 5.5, revision: 1 }])
  await expect(save).toBeDisabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})

test('asks before closing an incident and refreshes the history after saving', async ({ page }) => {
  const commands = await openReport(page, {
    kind: 'incidents',
    active: 1,
    closed: 0,
    failed: 0,
    more: false,
    items: [{
      id: 8,
      metric: 'newErrorVisitors',
      threshold: 5,
      value: 8,
      peak: 12,
      detail: 'client · client.error · runtime',
      openedAt: time,
      closedAt: null,
      closedBy: null,
      lastSeen: time,
      delivery: 'off',
    }],
  })
  const close = page.getByRole('button', { name: 'Закрыть инцидент №8' })
  await close.click()
  await page.getByRole('button', { name: 'Отмена' }).click()
  expect(commands).toHaveLength(0)
  await close.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Закрыть инцидент' }).click()
  await expect(page.getByText('Закрыт вручную')).toBeVisible()
  expect(commands).toEqual([{ kind: 'closeIncident', id: 8 }])
})

test('displays resource measurements, supports a fullscreen chart and leaves missing data empty', async ({ page }) => {
  const metrics = {
    cpuPercent: 14,
    rssBytes: 240000000,
    lagMs: 42,
    connections: 7,
    databaseBytes: 5000000,
    storageBytes: 51000000,
    freeBytes: 10000000000,
    receivedBps: null,
    sentBps: null,
    rps: 2,
    p95Ms: 500,
    p99Ms: 800,
  }
  await openReport(page, {
    kind: 'infrastructure',
    latest: {
      ...metrics,
      sampledAt: time,
      uptimeSeconds: 2400,
      heapBytes: 36000000,
      totalBytes: 18000000000,
      activeConnections: 2,
      maxConnections: 100,
      poolTotal: 7,
      poolMax: 10,
      poolWaiting: 0,
      requests: 600,
      errorPercent: 1,
      dropped: 0,
    },
    trend: [{ time, ...metrics }],
    intervalMinutes: 10,
    slow: [],
    tables: [{ name: 'users', bytes: 64000 }],
  })
  await expect(page.locator('canvas')).toBeVisible()
  await page.getByRole('button', { name: 'Развернуть график' }).click()
  const dialog = page.getByRole('dialog', { name: 'Динамика ресурсов' })
  await dialog.getByRole('combobox', { name: 'Показатель инфраструктуры' }).click()
  await page.getByRole('option', { name: 'Входящий трафик' }).click()
  await expect(dialog.getByText('По этому показателю пока нет замеров')).toBeVisible()
  await dialog.getByRole('button', { name: 'Свернуть график' }).click()
  await expect(dialog).toBeHidden()
  await page.getByRole('combobox', { name: 'Показатель инфраструктуры' }).click()
  await page.getByRole('option', { name: 'Задержка API · p99' }).click()
  await expect(page.getByRole('img', { name: 'Задержка API · p99' })).toBeVisible()
})
