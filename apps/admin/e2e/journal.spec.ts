import type { ReportQuery } from '@injurka/trip-contract/admin'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const id = 'a724d0fb-4b04-407e-aa10-3271067e6712'
const sessionId = 'c59701d0-9869-4210-89a8-ec6ec042e357'
const time = '2026-03-01T10:04:30Z'
const actor = { kind: 'user', id } as const
const conditions = {
  source: 'trpc',
  operation: 'trip.create',
  release: '2.61.0',
  errors: true,
  code: 'CONFLICT',
  status: 409,
  frame: null,
  platform: 'web',
  window: { from: '2026-03-01T10:00:00Z', to: '2026-03-01T10:05:00Z' },
} as const
async function open(page: Page, filtered = false) {
  const requests: ReportQuery[] = []
  await page.addInitScript(() => {
    sessionStorage.setItem('trip-scheduler.admin.session', JSON.stringify({ admin: { id: 'test', name: 'Тест' }, accessToken: 'test' }))
  })
  await page.route('**/api/admin/report', (route) => {
    const query: ReportQuery = route.request().postDataJSON()
    requests.push(query)
    if (query.kind !== 'events')
      return route.abort()
    return route.fulfill({ json: {
      kind: 'events',
      items: [{
        id: 11,
        userId: id,
        guestId: null,
        sessionId,
        occurredAt: time,
        createdAt: time,
        source: 'trpc',
        operation: 'trip.create',
        platform: 'web',
        release: '2.61.0',
        failed: true,
        code: 'CONFLICT',
        status: 409,
        bytes: 42,
        durationMs: 120,
      }],
      visitor: null,
      sessions: query.actor ? [{ id: sessionId, firstSeen: time, lastSeen: time, platform: 'web', views: 3, requests: 2, errors: 1 }] : [],
      more: false,
    } })
  })
  const link = encodeURIComponent(JSON.stringify({ kind: 'events', days: 7, ...conditions }))
  await page.goto(filtered ? `#events?report=${link}` : '#events')
  await expect(page.getByRole('table', { name: 'Журнал событий' })).toBeVisible()
  return requests
}

test('drilling into visitor and session narrows the journal, preserves columns and exports events before collapsed sessions', async ({ page }) => {
  const requests = await open(page, true)
  const tools = page.getByRole('button', { name: 'Действия с отчётом' })
  await tools.click()
  await page.getByRole('switch', { name: 'Источник' }).click()
  await page.keyboard.press('Escape')
  const journal = page.getByRole('table', { name: 'Журнал событий' })
  await journal.getByRole('button', { name: /a724d0fb/ }).click()
  await expect(page.getByRole('button', { name: 'Вся активность посетителя' })).toBeVisible()
  expect(requests.at(-1)).toMatchObject({ ...conditions, actor })
  await journal.getByRole('button', { name: /c59701d0/ }).click()
  await expect(page.getByRole('button', { name: 'Хронология сессии' })).toBeVisible()
  expect(requests.at(-1)).toMatchObject({ ...conditions, actor, sessionId })
  await expect(journal.locator('tbody .source')).toBeHidden()
  await tools.click()
  await expect(page.getByRole('combobox', { name: 'Таблица' })).toHaveText('Журнал событий')
  await expect(page.getByRole('switch', { name: 'Источник' })).not.toBeChecked()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /CSV/ }).click()
  const csv = (await (await (await download).createReadStream()).toArray()).join('')
  expect(csv).toContain('trip.create')
  expect(csv).toContain('409 CONFLICT')
  expect(csv).not.toMatch(/Платформа|Источник|Подробности|tRPC/)
  await page.getByRole('button', { name: 'Вернуть все столбцы таблицы' }).click()
  await page.keyboard.press('Escape')
  await expect(journal.locator('tbody .source')).toBeVisible()
  await page.getByRole('button', { name: 'Вся активность посетителя' }).click()
  await expect.poll(() => requests.at(-1)).toEqual({ kind: 'events', days: 7, actor, errors: false })
})

test('manual conditions validate the input, allow explicit nulls and retain the other filters on removal', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  const requests = await open(page)
  await page.getByRole('button', { name: 'Добавить условие' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await dialog.getByLabel('Операция').fill('trip.create')
  await dialog.getByLabel('Экран или раздел').fill('trip-info')
  await dialog.getByLabel('Статус HTTP').fill('600')
  await dialog.getByLabel('ID сессии').fill('bad')
  await dialog.getByRole('button', { name: 'Применить' }).click()
  await expect(dialog.getByText('Укажите полный UUID сессии')).toBeVisible()
  await expect(dialog.getByText(/от 100 до 599/)).toBeVisible()
  expect(requests).toHaveLength(1)
  await dialog.getByLabel('ID сессии').fill(sessionId)
  await dialog.getByLabel('Статус HTTP').fill('409')
  await dialog.getByRole('switch', { name: 'Без кода' }).click()
  await dialog.getByLabel('Начало, UTC').fill('2026-03-01T10:00')
  await dialog.getByLabel('Конец, UTC').fill('2026-03-01T10:05')
  await dialog.getByRole('button', { name: 'Применить' }).click()
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => requests.at(-1)).toMatchObject({ operation: 'trip.create', sessionId, status: 409, code: null, screen: 'trip-info', window: { from: '2026-03-01T10:00:00.000Z', to: '2026-03-01T10:05:00.000Z' } })
  await page.getByRole('button', { name: /Убрать условие «Статус 409/ }).click()
  await expect.poll(() => requests.at(-1)).not.toHaveProperty('status')
  expect(requests.at(-1)).toMatchObject({ code: null, sessionId, screen: 'trip-info' })
  await page.getByRole('button', { name: '30 дней', exact: true }).click()
  await expect.poll(() => requests.at(-1)).not.toHaveProperty('window')
})

test('narrow event rows expand with the keyboard and hidden columns stay hidden at the breakpoint', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await open(page)
  const row = page.locator('tbody tr')
  const expand = page.getByRole('button', { name: 'Подробности события №11' })
  await expect(expand).toHaveAttribute('aria-expanded', 'false')
  expect(await row.evaluate(el => el.clientHeight)).toBeLessThan(110)
  await expect(row.locator('.visitor')).toBeHidden()
  await expand.press('Enter')
  await expect(row.locator('.visitor')).toBeVisible()
  await expect(row.locator('.source')).toBeVisible()
  await expand.click()
  await expect(row.locator('.visitor')).toBeHidden()
  await expand.click()
  await expect(row.locator('.visitor')).toBeVisible()
  await page.getByRole('button', { name: 'Действия с отчётом' }).click()
  for (const name of ['Источник', 'Результат'])
    await page.getByRole('switch', { name }).click()
  await page.keyboard.press('Escape')
  for (const width of [320, 390, 700, 701, 1024]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(row.locator('.source')).toBeHidden()
    await expect(row.locator('.outcome')).toBeHidden()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }
})
