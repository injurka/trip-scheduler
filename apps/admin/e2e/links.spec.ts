import type { ReportQuery } from '@injurka/trip-contract/admin'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const account = { id: 'alice', name: null }
const range = { from: '2026-04-03', to: '2026-04-04' }
const performance = { kind: 'performance', days: 30, range } as const
const view = { tab: 'api', sort: 'bytes', search: 'trip.' }
const actor = { kind: 'guest', id: '923dc47a-7480-4d82-b756-b4f3ca6ed9ba' } as const
const sessionId = '2078bc3e-a699-4303-9856-906980d53c43'

function link(query: ReportQuery, options = {}) {
  const params = new URLSearchParams({ report: JSON.stringify(query), view: JSON.stringify(options) })
  return `#${query.kind}?${params}`
}

async function currentSession(page: Page) {
  await page.addInitScript((admin) => {
    sessionStorage.setItem('trip-scheduler.admin.session', JSON.stringify({ admin, accessToken: 'test' }))
  }, account)
}

async function reauthenticate(page: Page, id: string) {
  await currentSession(page)
  const requests: ReportQuery[] = []
  await page.route('**/api/admin/login', route => route.fulfill({ json: { admin: { id, name: null }, accessToken: 'new' } }))
  await page.route('**/api/admin/report', (route) => {
    const query: ReportQuery = route.request().postDataJSON()
    requests.push(query)
    if (requests.length === 1)
      return route.fulfill({ status: 401 })
    if (query.kind === 'performance')
      return route.fulfill({ json: { kind: query.kind, operations: [], failures: [] } })
    return route.fulfill({ status: 503 })
  })
  await page.goto(link(performance, view))
  await expect(page.getByRole('alert')).toContainText('Сеанс завершён')
  await expect(page).toHaveURL(/#overview$/)
  await page.getByLabel('Электронная почта').fill(`${id}@example.invalid`)
  await page.getByLabel('Пароль', { exact: true }).fill('test')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect.poll(() => requests.length).toBe(2)
  return requests
}

test('retries the linked query and restores the local view after the same account signs back in', async ({ page }) => {
  const requests = await reauthenticate(page, account.id)
  expect(requests).toEqual([performance, performance])
  await expect(page).toHaveURL(/#performance$/)
  await expect(page.getByRole('button', { name: 'API и файлы' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByLabel('Поиск по таблице')).toHaveValue(view.search)
  await expect(page.getByRole('combobox', { name: 'Сортировка' })).toContainText('По объёму')
})

test('starts with the default overview if another administrator signs in', async ({ page }) => {
  const requests = await reauthenticate(page, 'bob')
  expect(requests).toEqual([performance, { kind: 'overview', days: 7 }])
  await expect(page).toHaveURL(/#overview$/)
})

for (const kind of ['events', 'sessions'] as const) {
  test(`${kind} permalink navigates relative to the cursor and can return to the start`, async ({ page }) => {
    await currentSession(page)
    await page.setViewportSize({ width: 360, height: 720 })
    const requests: ReportQuery[] = []
    const filters = { days: 30, range, errors: true, source: 'client' } as const
    const base = kind === 'events' ? { kind, ...filters } : { kind, ...filters, actor, sessionId, page: 1 }
    const query = base.kind === 'events' ? { ...base, before: 103 } : { ...base, after: 103 }
    await page.route('**/api/admin/report', (route) => {
      const current: ReportQuery = route.request().postDataJSON()
      requests.push(current)
      const cursor = current.kind === 'events' ? current.before : current.kind === 'sessions' ? current.after : undefined
      const more = cursor === 103 || cursor === undefined
      const row = {
        id: kind === 'events' ? 100 : 110,
        createdAt: '2026-04-03T11:00:00.000Z',
        source: 'client',
        operation: 'client.error',
        failed: true,
        bytes: null,
        durationMs: null,
      }
      return route.fulfill({ json: kind === 'events'
        ? { kind, items: [row], more }
        : { kind, items: [], timeline: [row], moreEvents: more, more: false } })
    })
    await page.goto(link(query))
    const pager = page.locator('.pager')
    const first = pager.getByRole('button', { name: 'К началу' })
    const next = pager.getByRole('button', { name: 'Далее' })
    await expect(first).toBeVisible()
    await expect(pager).not.toContainText('Страница')
    expect(requests).toEqual([query])
    await next.click()
    await expect(next).toBeDisabled()
    await expect(first).toBeVisible()
    expect(requests.at(-1)).toEqual(kind === 'events' ? { ...base, before: 100 } : { ...base, after: 110 })
    await pager.getByRole('button', { name: 'Назад' }).click()
    await expect(next).toBeEnabled()
    expect(requests.at(-1)).toEqual(query)
    await first.click()
    await expect(pager).toContainText('Страница 1')
    expect(requests.at(-1)).toEqual(base)
  })
}
