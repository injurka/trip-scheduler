import type { PerformanceReport, ReleasesReport, ReportQuery, SyncReport } from '@injurka/trip-contract/admin'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const userId = 'c0dd5242-ca32-400b-9953-db7e68484ac1'
const lastSeen = '2026-09-10T12:31:56.000Z'
const sync: SyncReport = {
  kind: 'sync',
  totals: {
    offline: 3,
    online: 2,
    storageErrors: 0,
    networkErrors: 5,
    failures: 1,
    retries: 1,
    recovered: 0,
    successes: 2,
    conflicts: 1,
    lastSyncAt: lastSeen,
    devices: 1,
    queuedDevices: 1,
    pending: 421,
  },
  devices: [{
    deviceId: '01234567-bb8b-4c7f-bda5-39abc6704c58',
    userId,
    guestId: null,
    platform: 'android',
    release: '2.0.4',
    dbVersion: 3,
    queueSize: 421,
    lastSyncAt: lastSeen,
    lastSeen,
    operation: 'sync.retry',
    code: 'gps',
    failures: 1,
    retries: 1,
    recovered: 0,
  }],
}
const releases: ReleasesReport = {
  kind: 'releases',
  releases: ['2.0.4', '2.0.3', '2.0.2'].map((release, i) => ({
    release,
    lastSeen,
    visitors: 20,
    sessions: 100,
    failedSessions: 3 + i,
    errors: 5,
    networkErrors: 2,
    requests: 40,
    apiErrors: 1,
    apiP95: 45,
    readyP95: 210 + 10 * i,
    readySamples: 22,
    fcp: 125,
    lcp: 175,
    inp: null,
    cls: 0.125,
  })),
}
const performance: PerformanceReport = {
  kind: 'performance',
  operations: [{
    source: 'client',
    operation: 'page.inp',
    screen: 'trip-info',
    hits: 31,
    visitors: 20,
    errors: 0,
    p50: 20,
    p95: 50,
    p99: 130,
    max: 140,
    bytes: null,
  }],
  network: { requests: 420, failures: 3, bytes: 42, rps: 0.02, timeouts: 1 },
  layoutShift: { p75: 0.125, hits: 24 },
  failures: [],
}

async function open(page: Page, response: ReleasesReport | SyncReport | PerformanceReport) {
  await page.route('**/api/admin/login', route => route.fulfill({
    json: { admin: { id: 'diagnostics', name: 'Администратор' }, accessToken: 'test-token' },
  }))
  await page.route('**/api/admin/report', (route) => {
    const query: ReportQuery = route.request().postDataJSON()
    return route.fulfill({ json: query.kind === 'events' ? { kind: 'events', visitor: null, sessions: [], items: [], more: false } : response })
  })
  await page.goto(`#${response.kind}`)
  await page.getByLabel('Электронная почта').fill('admin@example.invalid')
  await page.getByLabel('Пароль', { exact: true }).fill('test')
  await page.getByRole('button', { name: 'Войти' }).click()
}

function journal(page: Page) {
  return page.waitForRequest(request => request.url().endsWith('/api/admin/report') && request.postDataJSON().kind === 'events')
}

test('compares selected versions and drills into release errors', async ({ page }) => {
  await open(page, releases)
  await expect(page.getByText('−10 мс')).toBeVisible()
  await page.getByRole('combobox', { name: 'Базовая версия' }).click()
  await page.getByRole('option', { name: '2.0.2' }).click()
  await expect(page.getByText('−20 мс')).toBeVisible()
  const request = journal(page)
  await page.getByRole('button', { name: /Ошибки релиза 2\.0\.4/ }).click()
  expect((await request).postDataJSON()).toMatchObject({ release: '2.0.4', errors: true })
})

test('swaps versions with the keyboard and compares a release from the sorted list without fetching again', async ({ page }) => {
  const queries: ReportQuery[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/api/admin/report'))
      queries.push(request.postDataJSON())
  })
  await open(page, releases)
  const comparison = page.getByRole('table', { name: 'Сравнение версий' })
  const list = page.getByRole('table', { name: /Стабильность релизов/ })
  const current = page.getByRole('combobox', { name: 'Релиз', exact: true })
  const base = page.getByRole('combobox', { name: 'Базовая версия' })
  await current.focus()
  await page.keyboard.press('Tab')
  const swap = page.getByRole('button', { name: 'Поменять версии местами' })
  await expect(swap).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(current).toHaveText('2.0.3')
  await expect(base).toHaveText('2.0.4')
  await expect(comparison.getByText('+10 мс')).toBeVisible()
  await expect(comparison.getByText('+4,8%')).toBeVisible()
  await page.getByRole('combobox', { name: 'Сортировка релизов' }).click()
  await page.getByRole('option', { name: 'По доле сессий с ошибками' }).click()
  await expect(list.getByRole('row').nth(1)).toContainText('2.0.2')
  await list.getByRole('button', { name: 'Сравнить 2.0.3 с 2.0.2' }).click()
  await expect(page.getByRole('heading', { name: 'Сравнение версий' })).toBeFocused()
  await expect(base).toHaveText('2.0.2')
  await expect(comparison.getByText('−10 мс')).toBeVisible()
  expect(queries).toEqual([{ kind: 'releases', days: 7 }])
})

test('keeps one-sided measurements on a phone, expands missing rows and exports the filtered changes', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  const [current, base] = releases.releases
  await open(page, { kind: 'releases', releases: [
    { ...current, readySamples: 2, lcp: null },
    { ...base, readySamples: 1 },
  ] })
  const table = page.getByRole('table', { name: 'Сравнение версий' })
  await expect(page.getByText('Можно сравнить 6 из 8 показателей')).toBeVisible()
  await expect(page.getByText(/При 1–19 замерах/)).toBeVisible()
  await expect(table.getByText('175 мс')).toBeVisible()
  await expect(table.getByText(/Отклик · INP/)).toHaveCount(0)
  await page.getByRole('button', { name: /Без замеров · 1/ }).click()
  await expect(table.getByText(/Отклик · INP/)).toBeVisible()
  await page.getByRole('button', { name: 'Без сравнения 2' }).click()
  await expect(table.locator('tbody tr')).toHaveCount(2)
  await expect(table.getByText('175 мс')).toBeVisible()
  await page.getByRole('button', { name: 'Лучше 2' }).click()
  await expect(table.locator('tbody tr')).toHaveCount(2)
  await expect(table.getByText('−10 мс')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.getByRole('button', { name: 'Действия с отчётом' }).click()
  await page.getByRole('switch', { name: 'Изменение, %' }).click()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: /CSV/ }).click()
  const stream = await (await pending).createReadStream()
  const csv = (await stream.toArray()).join('')
  expect(csv).toContain('"Показатель";"2.0.4";"2.0.3";"Разница"')
  expect(csv).toContain('210 мс Замеров · 2')
  expect(csv).not.toMatch(/Отклик|Изменение|LCP/)
})

test('keeps the journal accessible for versions with events but no readings', async ({ page }) => {
  const rows = releases.releases.map(row => ({
    ...row,
    sessions: 0,
    failedSessions: 0,
    requests: 0,
    apiErrors: 0,
    readySamples: 0,
    readyP95: null,
    apiP95: null,
    fcp: null,
    lcp: null,
    cls: null,
  }))
  await open(page, { kind: 'releases', releases: rows })
  await expect(page.getByText(/есть события, но нет замеров/)).toBeVisible()
  await expect(page.getByRole('table', { name: 'Сравнение версий' })).toHaveCount(0)
  await page.getByRole('button', { name: /Без замеров · 8/ }).click()
  await expect(page.getByRole('table', { name: 'Сравнение версий' }).locator('tbody tr')).toHaveCount(8)
  const request = journal(page)
  await page.getByRole('button', { name: 'Журнал релиза 2.0.3' }).click()
  expect((await request).postDataJSON()).toMatchObject({ release: '2.0.3' })
})

test('shows a single release without a fictitious comparison and keeps it after a failed refresh', async ({ page }) => {
  await open(page, { kind: 'releases', releases: releases.releases.slice(0, 1) })
  const table = page.getByRole('table', { name: 'Показатели версии' })
  await expect(table.getByText('210 мс')).toBeVisible()
  await expect(table.getByRole('columnheader')).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Поменять версии местами' })).toHaveCount(0)
  await page.route('**/api/admin/report', route => route.fulfill({ status: 500 }), { times: 1 })
  await page.getByRole('button', { name: 'Обновить', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('последнего успешного обновления')
  await expect(table.getByText('210 мс')).toBeVisible()
  await page.route('**/api/admin/report', route => route.fulfill({ json: { kind: 'releases', releases: [] } }))
  await page.getByRole('button', { name: 'Повторить' }).click()
  await expect(page.getByText('За этот период нет событий с версией приложения')).toBeVisible()
})

test('keeps queue snapshots readable on a phone and opens the correct actor', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await open(page, sync)
  await expect(page.locator('td[data-label="Очередь GPS"]')).toHaveText('421')
  await expect(page.getByText('2.0.4 · БД 3')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  const request = journal(page)
  await page.getByRole('button', { name: /Журнал посетителя · 01234567/ }).click()
  expect((await request).postDataJSON()).toMatchObject({ actor: { kind: 'user', id: userId } })
})

test('displays p99, keeps CLS unitless and links network failures to the journal', async ({ page }) => {
  await open(page, performance)
  await expect(page.getByText('130 мс')).toBeVisible()
  await expect(page.getByText('0,125', { exact: true })).toBeVisible()
  const request = journal(page)
  await page.getByRole('button', { name: 'Ошибки сети в журнале' }).click()
  expect((await request).postDataJSON()).toMatchObject({ operation: 'network.error', source: 'client' })
})

test('saved filters restore the comparison after a reload without changing the report payload', async ({ page }) => {
  await open(page, releases)
  await page.getByRole('combobox', { name: 'Базовая версия' }).click()
  await page.getByRole('option', { name: '2.0.2' }).click()
  await expect(page.getByText('−20 мс')).toBeVisible()
  await page.getByRole('button', { name: 'Лучше 2' }).click()
  await page.getByRole('combobox', { name: 'Сортировка релизов' }).click()
  await page.getByRole('option', { name: 'По числу сессий' }).click()
  await page.getByRole('button', { name: 'Фильтры' }).click()
  await page.getByLabel('Название набора').fill('Сравнить версии')
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(page.getByRole('button', { name: /Сравнить версии Релизы/ })).toBeVisible()
  await page.reload()
  await expect(page.getByText('−10 мс')).toBeVisible()
  await page.getByRole('button', { name: 'Фильтры' }).click()
  await page.getByRole('button', { name: /Сравнить версии Релизы/ }).click()
  await expect(page.getByText('−20 мс')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Лучше 2' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('combobox', { name: 'Сортировка релизов' })).toHaveText('По числу сессий')
})

test('applies individual tolerances on mobile and keeps the selected platform in release errors', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, releases)
  await page.getByRole('combobox', { name: 'Платформа' }).click()
  await page.getByRole('option', { name: 'Android' }).click()
  await page.getByRole('button', { name: 'Допуски по метрикам' }).click()
  await page.getByRole('combobox', { name: 'Запуск приложения' }).click()
  await page.getByRole('option', { name: 'Свыше 5%' }).click()
  await page.getByRole('button', { name: 'Готово' }).click()
  await expect(page.getByText('В допуске · 5%')).toBeVisible()
  const request = journal(page)
  await page.getByRole('button', { name: /Ошибки релиза 2\.0\.4/ }).click()
  expect((await request).postDataJSON()).toMatchObject({ platform: 'android', release: '2.0.4', errors: true })
})
