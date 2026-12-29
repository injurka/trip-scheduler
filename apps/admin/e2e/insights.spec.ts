import type { Report, ReportQuery } from '@injurka/trip-contract/admin'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const asOf = '2026-03-03T11:30:00Z'
const audience = { users: 5, guests: 1, sessions: 9, requests: 42, views: 18, errors: 1 }
const usage = { requests: 1, users: 1, inputTokens: 10, outputTokens: 5, estimatedUsd: 0.000002 }
const attempts = { attempts: 2, errors: 1, fallback: 1, repair: 0, retry: 0, averageMs: 250, p95: 400 }
const metrics = { registrations: 3, trips: 2, sessionMs: 120000, dau: 4, wau: 6, mau: 21 }
const reports = {
  visitors: { kind: 'visitors', items: [], more: false },
  performance: { kind: 'performance', operations: [], failures: [] },
  overview: {
    kind: 'overview',
    totals: { ...audience, active: 3, returning: 2, readyP95: 380, apiP95: 200, readySamples: 4, apiErrors: 1 },
    trend: [
      { ...audience, time: '2026-03-01T00:00:00Z', views: 6 },
      { ...audience, time: '2026-03-02T00:00:00Z', views: 9 },
      { ...audience, time: asOf, views: 3 },
    ],
    platforms: [],
    usage: [],
    insights: {
      ...metrics,
      telemetryCutoff: '2025-12-01T10:00:00Z',
      start: '2026-03-01T00:00:00Z',
      end: asOf,
      compareStart: '2026-02-26T00:00:00Z',
      compareEnd: '2026-02-28T11:30:00Z',
      previous: { ...metrics, trips: 0, visitors: 3, views: 18, requests: 20, errors: 0, readyP95: null },
      trend: [{ time: asOf, registrations: 3, trips: 2, readyP95: 380, sessionMs: 120000 }],
      heatmap: [{ weekday: 1, hour: 10, views: 18 }],
      problems: [{ operation: 'trip.create', source: 'trpc', hits: 1, visitors: 1, lastSeen: asOf }],
    },
  },
  retention: {
    kind: 'retention',
    horizons: [1, 7],
    cohorts: [{ date: '2026-03-01', users: 2, guests: 2, returns: [{ users: 1, guests: 0 }, null] }],
  },
  trips: {
    kind: 'trips',
    total: 1,
    authors: 1,
    shared: 0,
    published: 0,
    sources: [{ source: 'unknown', count: 1, authors: 1, draft: 1, planned: 0, completed: 0, days: 1, activities: 0 }],
  },
  funnels: {
    kind: 'funnels',
    funnels: [{ name: 'Создание поездки', steps: [
      { operation: 'page.view', screen: 'trip-list', visitors: 5 },
      { operation: 'trip.create', visitors: 2 },
      { operation: 'page.view', screen: 'trip-info', visitors: 1 },
    ] }],
    features: [{ operation: 'trip.create', hits: 2, errors: 0, visitors: 2 }],
    openings: [{ operation: 'trip.section', screen: 'day', hits: 5, visitors: 3, withoutAction: 1 }],
  },
  ai: {
    kind: 'ai',
    current: { asOf, todayUsd: 0.12, weekUsd: 0.15, monthUsd: 0.18, forecastUsd: 0.75 },
    totals: usage,
    models: [{ ...usage, model: 'test-model' }],
    features: [{ ...usage, operation: 'aiTripGeneration:repair' }],
    trend: [{ date: '2026-03-01', requests: 1, estimatedUsd: usage.estimatedUsd }],
    provider: attempts,
    providerModels: [{ ...attempts, model: 'test-model' }],
    failures: [{ model: 'test-model', errorCode: 'HTTP_429', hits: 1, lastSeen: asOf }],
  },
} satisfies Record<string, Report>

async function login(page: Page, view: keyof typeof reports, incomplete = false) {
  await page.route('**/api/admin/login', route => route.fulfill({
    json: { admin: { id: 'test-admin', name: 'Администратор' }, accessToken: 'test-token' },
  }))
  await page.route('**/api/admin/report', (route) => {
    const query: ReportQuery = route.request().postDataJSON()
    if (query.kind === 'overview' && incomplete) {
      return route.fulfill({
        json: { ...reports.overview, insights: { ...reports.overview.insights, telemetryCutoff: '2026-03-01T00:00:00Z' } },
      })
    }
    const json = query.kind === 'events'
      ? { kind: 'events', items: [], sessions: [], visitor: null, more: false }
      : reports[query.kind as keyof typeof reports]
    return json ? route.fulfill({ json }) : route.abort()
  })
  await page.goto(`#${view}`)
  await page.getByLabel('Электронная почта').fill('admin@example.invalid')
  await page.getByLabel('Пароль', { exact: true }).fill('test')
  await page.getByRole('button', { name: 'Войти' }).click()
}

test('comparison handles zero baselines, chart expands and the problem opens the error journal', async ({ page }) => {
  await login(page, 'overview')
  await expect(page.getByRole('img', { name: 'Динамика показателя «Просмотры»' })).toBeVisible()
  await expect(page.getByText('+100%', { exact: true })).toBeVisible()
  await expect(page.getByText('+2', { exact: true })).toBeVisible()
  await expect(page.getByText(/Без замеров ранее/)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Тепловая карта просмотров' }).locator('td')).toHaveCount(168)
  const canvas = page.locator('.trend canvas')
  const width = await canvas.evaluate(el => el.parentElement!.clientWidth)
  await page.getByRole('button', { name: 'Развернуть график' }).click()
  const full = page.getByRole('dialog', { name: 'Динамика' })
  await expect(full.locator('canvas')).toBeVisible()
  await expect.poll(() => full.locator('canvas').evaluate(el => el.clientWidth)).toBeGreaterThan(width)
  await page.keyboard.press('Escape')
  await expect(full).toBeHidden()
  await expect.poll(() => canvas.evaluate(el => el.clientWidth)).toBe(width)
  const request = page.waitForRequest('**/api/admin/report')
  await page.getByRole('button', { name: /Создание поездки/ }).click()
  expect((await request).postDataJSON()).toMatchObject({ kind: 'events', errors: true, source: 'trpc', operation: 'trip.create' })
})

test('cohorts exclude immature days and recalculate audience denominators', async ({ page }) => {
  await login(page, 'retention')
  const row = page.getByRole('row', { name: /01.03.2026/ })
  await expect(row).toContainText('25%')
  await expect(row).toContainText('—')
  await page.getByRole('button', { name: 'Аккаунты', exact: true }).click()
  await expect(row).toContainText('50%')
  await page.getByRole('button', { name: 'Гости', exact: true }).click()
  await expect(row).toContainText('0 из 2')
})

test('funnel losses and section openings lead to the right journal filter', async ({ page }) => {
  await login(page, 'funnels')
  await expect(page.getByText(/Отсев 3 \(60%\)/)).toBeVisible()
  await page.getByRole('button', { name: 'Страницы', exact: true }).click()
  await expect(page.getByText('Открытий с известной сессией за период нет')).toBeVisible()
  await page.getByRole('button', { name: 'Разделы поездки', exact: true }).click()
  const request = page.waitForRequest('**/api/admin/report')
  await page.getByRole('button', { name: 'План дня', exact: true }).click()
  expect((await request).postDataJSON()).toMatchObject({ kind: 'events', screen: 'day', operation: 'trip.section' })
})

test('mobile trip and AI reports preserve unknown origin, small costs, repairs and failures', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await login(page, 'trips')
  await expect(page.getByRole('cell', { name: 'Источник неизвестен' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await page.goto('#ai')
  await page.getByRole('button', { name: 'Функции', exact: true }).click()
  await expect(page.getByText('Генерация поездки · исправление')).toBeVisible()
  await expect(page.getByText(/0,000002/).first()).toBeVisible()
  await expect(page.getByText('HTTP_429')).toBeVisible()
  await page.getByRole('button', { name: 'Расходы по дням' }).click()
  await expect(page.getByRole('cell', { name: '01.03.2026' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})

test('narrow overview keeps the heatmap scroll inside the card and discloses incomplete history', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await login(page, 'overview', true)
  await expect(page.getByText(/90 дней хранения событий/)).toBeVisible()
  await expect(page.getByText('+100%', { exact: true })).toHaveCount(0)
  await expect(page.getByText('+2', { exact: true })).toBeVisible()
  await expect(page.getByText('Неполная история', { exact: true })).toHaveCount(2)
  await expect(page.getByText('Нет сравнения', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Тепловая карта просмотров' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})

test('overview shortcuts navigate with a fresh audience, error filter or performance report', async ({ page }) => {
  await login(page, 'overview')
  const cards = page.getByRole('group', { name: 'Главные показатели' })
  await expect(cards.getByRole('button')).toHaveCount(4)
  await expect(cards.getByRole('button', { name: /^Ошибки/ })).toContainText('1 из 42')
  for (const [name, expected] of [
    [/^Онлайн/, { kind: 'visitors', activeOnly: true }],
    [/^Посетители/, { kind: 'visitors', audience: 'all', activeOnly: false }],
    [/^Ошибки/, { kind: 'events', errors: true }],
    [/^Запуск p95/, { kind: 'performance' }],
  ] as const) {
    const request = page.waitForRequest('**/api/admin/report')
    await cards.getByRole('button', { name }).click()
    expect((await request).postDataJSON()).toMatchObject(expected)
    if (expected.kind === 'performance')
      await expect(page.getByLabel('Поиск по таблице')).toHaveValue('app.ready')
    await page.goto('#overview')
    await expect(cards).toBeVisible()
  }
})

test('custom overview visibility survives reload and can be restored on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await login(page, 'overview')
  const configure = page.getByRole('button', { name: 'Настроить обзор' })
  const dialog = page.getByRole('dialog', { name: 'Настроить обзор' })
  const cards = page.getByRole('group', { name: 'Главные показатели' }).getByRole('button')
  const chart = page.getByRole('heading', { name: 'Динамика', exact: true })
  await configure.click()
  for (const name of ['Онлайн · 5 мин', 'DAU · день', 'Динамика'])
    await dialog.getByRole('switch', { name, exact: true }).click()
  await dialog.getByRole('button', { name: 'Применить' }).click()
  await expect(cards).toHaveCount(3)
  await page.reload()
  await expect(cards).toHaveCount(3)
  await expect(page.getByText('DAU · день', { exact: true })).toBeHidden()
  await expect(chart).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Частые проблемы' })).toBeVisible()
  await configure.click()
  await dialog.getByRole('button', { name: 'Показать всё' }).click()
  await dialog.getByRole('button', { name: 'Применить' }).click()
  await expect(cards).toHaveCount(4)
  await expect(page.getByText('DAU · день', { exact: true })).toBeVisible()
  await expect(chart).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})
