import type { ReportFreshness, ReportQuery, ReportResponse } from '@injurka/trip-contract/admin'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const freshness: ReportFreshness = {
  enabled: true,
  lastReceivedAt: '2026-03-01T22:17:12Z',
  generatedAt: '2026-03-02T03:04:05Z',
}
const settings = { kind: 'settings', enabled: true, retentionDays: 90, freshness } as const
const trips = {
  kind: 'trips',
  total: 17,
  authors: 1,
  shared: 0,
  published: 0,
  sources: [],
  freshness,
} satisfies ReportResponse

async function start(page: Page, initial: ReportResponse, query?: ReportQuery) {
  const state = { report: initial, failed: false, requests: 0 }
  await page.route('**/api/admin/login', route => route.fulfill({
    json: { admin: { id: 'test-admin', name: 'Администратор' }, accessToken: 'test' },
  }))
  await page.route('**/api/admin/report', (route) => {
    state.requests++
    return state.failed ? route.fulfill({ status: 503 }) : route.fulfill({ json: state.report })
  })
  const link = query ? `?report=${encodeURIComponent(JSON.stringify(query))}` : ''
  await page.goto(`#${initial.kind}${link}`)
  await page.getByLabel('Электронная почта').fill('admin@example.invalid')
  await page.getByLabel('Пароль', { exact: true }).fill('test')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('button', { name: /Обновлено в 03:04:05 UTC/ })).toBeVisible()
  return state
}

test('failed refresh keeps the last report and distinguishes API time, reception and collection state', async ({ page }) => {
  const state = await start(page, trips)
  const refresh = page.getByRole('button', { name: 'Обновить', exact: true })
  state.failed = true
  await refresh.click()
  await expect(page.getByText('17', { exact: true })).toBeVisible()
  await expect(page.getByText(/Показаны данные последнего успешного/)).toBeVisible()
  await page.getByRole('button', { name: /Данные на 03:04:05 UTC/ }).click()
  const details = page.getByRole('dialog', { name: 'Актуальность данных' })
  await expect(details).toContainText('02.03 03:04:05 UTC')
  await expect(details).toContainText('01.03 22:17:12 UTC')
  await expect(details).toContainText('Обновить отчёт не удалось')
  await page.keyboard.press('Escape')
  state.failed = false
  state.report = { ...trips, total: 18, freshness: { ...freshness, enabled: false } }
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(page.getByText('18', { exact: true })).toBeVisible()
  await expect(page.getByText(/Сбор событий отключён/)).toBeVisible()
  await expect(page.getByText(/Показаны данные последнего успешного/)).toHaveCount(0)
  state.report = { ...trips, freshness: { ...freshness, lastReceivedAt: null } }
  await refresh.click()
  await expect(page.getByText(/В хранилище пока нет событий/)).toBeVisible()
  await expect(page.getByText(/Сбор событий отключён/)).toHaveCount(0)
})

test('one switch in settings persists its interval and catches up only once when returning to the tab', async ({ page }) => {
  await page.clock.install()
  const state = await start(page, settings)
  const live = page.getByRole('switch', { name: 'Автоматически' })
  await expect(page.getByRole('group', { name: 'Период' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Даты' })).toHaveCount(0)
  await expect(page.getByRole('switch')).toHaveCount(1)
  await page.getByRole('combobox', { name: 'Интервал' }).click()
  await page.getByRole('option', { name: '30 секунд' }).click()
  await live.click()
  await page.reload()
  await expect(live).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('combobox', { name: 'Интервал' })).toContainText('30 секунд')
  await expect(page.getByText(/Обновлено в/)).toBeVisible()
  const requests = state.requests
  const hidden = (value: boolean) => page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }, value)
  await hidden(true)
  await page.clock.fastForward(125_000)
  expect(state.requests).toBe(requests)
  await hidden(false)
  await expect.poll(() => state.requests).toBe(requests + 1)
  await expect(page.getByText(/Обновлено в/)).toBeVisible()
  await page.clock.fastForward(30_000)
  await expect.poll(() => state.requests).toBe(requests + 2)
  await live.click()
  await page.clock.fastForward(60_000)
  expect(state.requests).toBe(requests + 2)
})

test('past dates never silently substitute a historical sample for the current alert preview', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.clock.install()
  await start(page, {
    kind: 'alerts',
    freshness,
    sampledAt: '2026-03-02T03:03:05Z',
    historicalAt: '2026-03-01T23:59:00Z',
    telegramReady: false,
    rules: [{
      metric: 'p95Ms',
      threshold: 1000,
      value: 1250,
      historicalValue: 25,
      enabled: true,
      telegram: false,
      active: 1,
      incidents: 0,
      revision: 1,
      updatedAt: null,
    }],
  }, { kind: 'alerts', days: 7, range: { from: '2026-03-01', to: '2026-03-01' } })
  await expect(page.getByRole('button', { name: /01\.03\.2026/ })).toBeVisible()
  await page.getByRole('button', { name: 'Проверить', exact: true }).click()
  await expect(page.getByText(/Порог достигнут/)).toBeVisible()
  await page.clock.fastForward(125_000)
  await expect(page.getByText(/Снимок устарел/)).toBeVisible()
  await expect(page.getByText(/Порог достигнут/)).toHaveCount(0)
  const archive = page.getByRole('switch', { name: /Снимок за период/ })
  await archive.click()
  await expect(page.getByText(/Архив · 01\.03 23:59:00 UTC/)).toBeVisible()
  await expect(page.getByText(/Порог не достигнут/)).toBeVisible()
  await expect(page.getByText(/Открыт инцидент/)).toBeVisible()
  await archive.click()
  await expect(page.getByText(/Актуального замера нет/)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})
