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
  adoption: {
    kind: 'adoption',
    viewers: 5,
    actions: [{ operation: 'trip.create', activeVisitors: 2, users: 2, guests: 1, hits: 8, errors: 2 }],
    returns: [{ day: 1, eligibleUsers: 4, returnedUsers: 2, eligibleGuests: 1, returnedGuests: 0 }],
  },
  retention: {
    kind: 'retention',
    horizons: [1, 3, 7, 14, 30],
    cohorts: [{ date: '2026-03-01', users: 2, guests: 2, returns: [{ users: 1, guests: 0 }, null, null, null, null] }],
  },
  trips: {
    kind: 'trips',
    total: 3,
    authors: 1,
    shared: 0,
    published: 0,
    sources: [
      { source: 'manual', count: 2, authors: 1, draft: 0, planned: 2, completed: 0, days: 2, activities: 4 },
      { source: 'unknown', count: 1, authors: 1, draft: 1, planned: 0, completed: 0, days: 1, activities: 0 },
    ],
    activation: [{ source: 'manual', eligible: 2, withActivity: 2, returned: 1, immature: 0, unknown: 0 }],
  },
  funnels: {
    kind: 'funnels',
    funnels: [{ name: 'Создание поездки', steps: [
      { operation: 'page.view', screen: 'trip-list', visitors: 5 },
      { operation: 'trip.create', visitors: 2 },
      { operation: 'page.view', screen: 'trip-info', visitors: 1 },
    ], segments: [{ dimension: 'release', value: '2.61', started: 4, converted: 1 }] }],
    outcomes: {
      publication: { starts: 3, tracked: 2, completed: 1 },
      generation: { starts: 2, tracked: 2, completed: 0 },
    },
    features: [{ operation: 'trip.create', hits: 2, errors: 0, visitors: 2 }],
    openings: [{ operation: 'trip.section', screen: 'day', hits: 5, visitors: 3, withoutAction: 1 }],
  },
  ai: {
    kind: 'ai',
    current: { asOf, todayUsd: 0.12, weekUsd: 0.15, monthUsd: 0.18, forecastUsd: 0.75 },
    budget: { enabled: false, dailyUsd: 0.1 },
    generations: {
      started: 4,
      done: 1,
      failed: 1,
      needsInput: 1,
      pending: 1,
      withUsage: 2,
      terminalUsd: 0.012,
      unsuccessfulUsd: 0.004,
      perSuccessUsd: 0.012,
    },
    totals: usage,
    models: [{ ...usage, model: 'test-model' }],
    features: [{ ...usage, operation: 'aiTripGeneration:repair' }],
    trend: [{ date: '2026-03-01', requests: 1, estimatedUsd: usage.estimatedUsd }],
    provider: attempts,
    providerModels: [{ ...attempts, model: 'test-model' }],
    failures: [{ model: 'test-model', errorCode: 'HTTP_429', hits: 1, lastSeen: asOf }],
  },
} satisfies Record<string, Report>

async function login(page: Page, view: keyof typeof reports, history?: 'partial' | 'expired') {
  await page.route('**/api/admin/login', route => route.fulfill({
    json: { admin: { id: 'test-admin', name: 'Администратор' }, accessToken: 'test-token' },
  }))
  await page.route('**/api/admin/report', (route) => {
    const query: ReportQuery = route.request().postDataJSON()
    if (query.kind === 'overview' && history === 'partial') {
      return route.fulfill({
        json: { ...reports.overview, insights: { ...reports.overview.insights, telemetryCutoff: '2026-03-01T00:00:00Z' } },
      })
    }
    if (history === 'expired') {
      const freshness = { generatedAt: asOf, enabled: true, lastReceivedAt: asOf, telemetryCutoff: '2025-12-03T11:30:00Z' }
      if (query.kind === 'ai')
        return route.fulfill({ json: { ...reports.ai, freshness, generations: undefined, provider: { ...attempts, attempts: 0 }, providerModels: [], failures: [] } })
      if (query.kind === 'funnels')
        return route.fulfill({ json: { ...reports.funnels, freshness, openings: [], features: [], outcomes: undefined } })
      return route.fulfill({ json: { ...reports.trips, freshness } })
    }
    const json = query.kind === 'events'
      ? { kind: 'events', items: [], sessions: [], visitor: null, more: false }
      : reports[query.kind as keyof typeof reports]
    return json ? route.fulfill({ json }) : route.abort()
  })
  const query = { kind: view, days: 7, range: { from: '2025-11-01', to: '2025-11-07' } }
  const link = history === 'expired' ? `?report=${encodeURIComponent(JSON.stringify(query))}` : ''
  await page.goto(`#${view}${link}`)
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

test('switching return definitions preserves period and makes cohort scrolling discoverable', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await login(page, 'adoption')
  const actions = page.getByRole('region', { name: 'Охват действий' })
  await expect(actions).toContainText('40%')
  await expect(actions).toContainText('2 из 5')
  await page.getByRole('button', { name: '30 дней', exact: true }).click()
  const request = page.waitForRequest(req => req.url().endsWith('/api/admin/report') && req.postDataJSON().kind === 'retention')
  await page.getByRole('link', { name: /^По когортам/ }).click()
  expect((await request).postDataJSON()).toMatchObject({ kind: 'retention', days: 30 })
  const region = page.getByRole('region', { name: 'Удержание посетителей' })
  await expect(page.getByText('Ещё столбцы →')).toBeVisible()
  await region.evaluate((el) => {
    el.scrollLeft = el.scrollWidth
  })
  await expect(page.getByText('← Ещё столбцы', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})

test('funnel losses and section openings lead to the right journal filter', async ({ page }) => {
  await login(page, 'funnels')
  await expect(page.getByText('Завершено 1 из 2 отслеженных')).toBeVisible()
  await expect(page.getByText(/Без привязки · 1/)).toBeVisible()
  await page.getByRole('button', { name: 'По платформам и версиям' }).click()
  await expect(page.locator('.segment').filter({ hasText: 'Релиз · 2.61' })).toContainText('25%')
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
  await expect(page.locator('[data-table-id="activation"]')).toContainText('50%')
  await expect(page.getByRole('cell', { name: 'Источник неизвестен' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  await page.goto('#ai')
  await expect(page.getByText('За готовую поездку')).toBeVisible()
  await expect(page.locator('.spend')).toContainText('120%')
  await expect(page.getByRole('link', { name: 'Настроить уведомление' })).toHaveAttribute('data-metric', 'dailyUsd')
  await expect(page.getByText('1 из 3 завершённых')).toBeVisible()
  await page.getByRole('button', { name: 'Функции', exact: true }).click()
  await expect(page.getByText('Генерация поездки · исправление')).toBeVisible()
  await expect(page.getByText(/0,000002/).first()).toBeVisible()
  await expect(page.getByText('HTTP_429')).toBeVisible()
  await page.getByRole('button', { name: 'Расходы по дням' }).click()
  await expect(page.getByRole('cell', { name: '01.03.2026' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
})

test('expired events do not turn into zero conversions or hide trip sources and actual costs', async ({ page }) => {
  await login(page, 'trips', 'expired')
  await expect(page.getByText(/Статистика событий недоступна/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Как создают поездки' })).toBeVisible()
  await expect(page.locator('[data-table-id="activation"]')).toHaveCount(0)
  await page.goto('#ai')
  await expect(page.getByRole('heading', { name: 'Структура расходов' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Ответы провайдера ИИ' })).toHaveCount(0)
  await page.goto('#funnels')
  await expect(page.getByRole('heading', { level: 1, name: /Воронки/ })).toBeVisible()
  await expect(page.getByText(/Статистика событий недоступна/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Открытия без действий' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Создание поездки' })).toHaveCount(0)
})

test('narrow overview keeps the heatmap scroll inside the card and discloses incomplete history', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await login(page, 'overview', 'partial')
  await expect(page.getByText(/90 дней хранения событий/)).toBeVisible()
  await expect(page.getByText('+100%', { exact: true })).toHaveCount(0)
  await expect(page.getByText('+2', { exact: true })).toBeVisible()
  await expect(page.getByText('Неполная история', { exact: true })).toHaveCount(2)
  await expect(page.getByText('Нет сравнения', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Тепловая карта просмотров' })).toBeVisible()
  await expect(page.getByText('Прокрутите по горизонтали ↔')).toBeVisible()
  const heatmap = page.getByRole('grid', { name: 'Просмотры по часам' })
  const output = page.getByRole('status', { name: 'Выбранный час' })
  const monday = heatmap.getByRole('gridcell', { name: 'Пн, 10:00 UTC · 18', exact: true })
  await monday.click()
  await expect(monday).toHaveAttribute('aria-selected', 'true')
  await expect(output).toHaveText('Пн, 10:00 UTC · 18')
  await page.mouse.move(0, 0)
  await heatmap.press('ArrowDown')
  await heatmap.press('ArrowRight')
  await expect(output).toHaveText('Вт, 11:00 UTC · 0')
  await heatmap.press('End')
  await expect(output).toHaveText('Вт, 23:00 UTC · 0')
  await expect(heatmap.getByRole('gridcell', { selected: true })).toBeInViewport()
  await heatmap.press('Control+Home')
  await expect(output).toHaveText('Пн, 0:00 UTC · 0')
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
