import type { ReportQuery } from '@injurka/trip-contract/admin'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const now = '2026-10-25T15:00:00.000Z'
const openedAt = '2026-10-24T23:58:00.000Z'
const metric = 'p95Ms'
const rule = { metric, threshold: 100, value: 227, revision: 1, enabled: true, telegram: false, active: 1, incidents: 1, updatedAt: null }
const freshness = {
  generatedAt: now,
  lastReceivedAt: now,
  enabled: true,
  telemetryCutoff: '2026-07-27T15:00:00.000Z',
  attention: { incidents: 1, budgetExceeded: false, regressions: 2 },
}
async function start(page: Page, hash: string) {
  const requests: ReportQuery[] = []
  const current = { ...rule }
  await page.addInitScript(() => {
    sessionStorage.setItem('trip-scheduler.admin.session', JSON.stringify({ admin: { id: 'alice', name: null }, accessToken: 'test' }))
  })
  await page.route('**/api/admin/report', (route) => {
    const query: ReportQuery = route.request().postDataJSON()
    requests.push(query)
    const { kind } = query
    const reports = {
      settings: { retentionDays: 90, enabled: true },
      issues: { groups: [], more: false },
      alerts: { rules: [current], sampledAt: now, telegramReady: false },
      incidents: { active: 1, closed: 0, failed: 0, more: false, items: [{ id: 8, metric, openedAt, lastSeen: now, peak: 320, threshold: 100, value: 227, delivery: 'off', closedAt: null, closedBy: null }] },
      sessions: { timeline: [], items: [], more: false, moreEvents: false },
      events: { items: [], more: false, visitor: null, sessions: [] },
      overview: { totals: { users: 0, guests: 0, active: 0, sessions: 0, views: 0, errors: 0, requests: 0, returning: 0, readyP95: null, apiP95: null, readySamples: 0 }, usage: [], trend: [], platforms: [] },
    }
    return route.fulfill({ json: { kind, freshness, ...reports[kind as keyof typeof reports] } })
  })
  await page.goto(hash ? `#${hash}` : '.')
  await expect(page.getByText(/Обновлено в/)).toBeVisible()
  return { requests, current }
}

test('expired history does not look like a clean error report', async ({ page }) => {
  const query = { kind: 'issues', page: 1, days: 7, range: { from: '2024-01-01', to: '2024-01-07' } }
  const { requests } = await start(page, `issues?report=${encodeURIComponent(JSON.stringify(query))}`)
  await expect(page.getByText(/Статистика событий недоступна/)).toBeVisible()
  await expect(page.getByText(/Ошибок с такими параметрами нет/)).toHaveCount(0)
  await page.getByRole('button', { name: 'За последние 7 дней' }).click()
  await expect(page.getByText(/Ошибок с такими параметрами нет/)).toBeVisible()
  expect(requests.at(-1)).not.toHaveProperty('range')
})

test('threshold draft and reason survive period changes and cannot overwrite a concurrent revision', async ({ page }) => {
  const { current } = await start(page, 'alerts')
  const field = page.getByLabel(/Задержка API · p95 · порог/)
  await field.fill('555')
  await page.getByLabel(/Причина изменения/).fill('Рост времени ответа')
  await page.getByRole('button', { name: '30 дней', exact: true }).click()
  await expect(field).toHaveValue('555')
  await expect(page.getByLabel(/Причина изменения/)).toHaveValue('Рост времени ответа')
  await page.getByRole('link', { name: 'Настройки' }).click()
  await expect(page.getByText('Оформление')).toBeVisible()
  current.threshold = 300
  current.revision++
  await page.goBack()
  await expect(field).toHaveValue('555')
  await expect(page.getByText(/Правило изменилось/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Загрузить', exact: true }).click()
  await expect(field).toHaveValue('300')
})

test('attention opens a filtered list, and incidents route to the exact rule and a half-hour time window across UTC midnight', async ({ page }) => {
  const { requests } = await start(page, 'overview')
  await page.getByRole('button', { name: /Регрессии за период/ }).click()
  await expect(page.getByText(/Ошибок с такими/)).toBeVisible()
  expect(requests.at(-1)).toMatchObject({ state: 'regressed', kind: 'issues' })
  await page.goBack()
  await page.getByRole('button', { name: /Открытые инциденты/ }).click()
  await expect(page.getByRole('button', { name: 'Открытые', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Правило', exact: true }).click()
  await expect(page.locator('#rule-p95Ms')).toBeFocused()
  await page.goBack()
  await page.getByRole('button', { name: 'События', exact: true }).click()
  await expect.poll(() => requests.at(-1)).toMatchObject({
    kind: 'events',
    range: { from: '2026-10-24', to: '2026-10-25' },
    window: { from: '2026-10-24T23:43:00.000Z', to: '2026-10-25T00:13:00.000Z' },
  })
})

test('drawer covers the tablet boundary and favorites, collapsed groups and density survive reload', async ({ page }) => {
  await start(page, 'settings')
  await page.getByRole('button', { name: 'Свободно' }).click()
  await page.getByRole('button', { name: 'В избранное · Инциденты' }).click()
  await page.getByRole('button', { name: 'Аудитория', exact: true }).click()
  await page.reload()
  await expect(page.locator('.shell')).toHaveAttribute('data-density', 'comfortable')
  await expect(page.getByRole('link', { name: 'Посетители' })).toHaveCount(0)
  await expect(page.locator('nav a').first()).toHaveAttribute('href', '#incidents')
  for (const width of [1020, 1021, 1024, 1120]) {
    await page.setViewportSize({ width, height: 768 })
    await expect(page.getByRole('button', { name: 'Меню', exact: true })).toBeVisible()
    expect(await page.locator('main').evaluate(el => el.clientWidth)).toBeGreaterThan(width - 30)
  }
})

test('a session UUID followed immediately by Enter waits for the server match', async ({ page }) => {
  const { requests } = await start(page, 'settings')
  const id = '498bffcc-4702-45c5-8736-c58c4c6a9c5e'
  const actor = { kind: 'user', id: 'bb4dd0ed-517b-4ee5-bc14-547c86fd0d97' }
  await page.route('**/api/admin/lookup', route => route.fulfill({ json: [{ kind: 'session', id, actor, from: '2026-10-24', to: '2026-10-25' }] }))
  await page.keyboard.press('Control+k')
  const input = page.getByPlaceholder('Раздел, действие, имя или ID')
  await input.fill(id)
  await input.press('Enter')
  await expect.poll(() => requests.at(-1)).toMatchObject({ kind: 'sessions', sessionId: id, actor })
})

test('back restores the period and scroll from a hashless overview without a request for the previous page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 })
  const { requests } = await start(page, '')
  await page.getByRole('button', { name: '30 дней', exact: true }).click()
  await expect.poll(() => requests.at(-1)?.days).toBe(30)
  await expect(page.locator('.overview-tools')).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 300))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(300)
  await page.getByRole('link', { name: 'Журнал событий' }).click()
  await page.getByRole('button', { name: 'Сегодня', exact: true }).click()
  await expect.poll(() => requests.at(-1)?.days).toBe(1)
  const count = requests.length
  await page.goBack()
  await expect(page.locator('.overview-tools')).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(300)
  expect(requests.slice(count)).toEqual([{ kind: 'overview', days: 30 }])
})

test('open incidents and settings stay within reach on a small laptop with a collapsed group', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await start(page, 'sessions')
  await expect(page.getByRole('link', { name: 'Инфраструктура' })).toBeInViewport({ ratio: 1 })
  await page.getByRole('button', { name: 'Эксплуатация' }).click()
  const shortcut = page.getByRole('button', { name: 'Перейти к открытым инцидентам · 1' })
  await expect(shortcut).toBeInViewport()
  await expect(page.getByRole('link', { name: 'Настройки' })).toBeInViewport()
  await shortcut.click()
  await expect(page.getByRole('button', { name: 'Открытые', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('link', { name: 'Инциденты' })).toHaveAttribute('aria-current', 'page')
})
