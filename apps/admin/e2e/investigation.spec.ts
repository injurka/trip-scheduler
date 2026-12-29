import type { IssueCommand, ReportQuery } from '@injurka/trip-contract/admin'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const id = '923dc47a-7480-4d82-b756-b4f3ca6ed9ba'
const sessionId = '2078bc3e-a699-4303-9856-906980d53c43'
const actor = { kind: 'guest', id } as const
const time = '2026-09-10T12:31:56.000Z'
const visitor = { guestId: id, userId: null, name: null, firstSeen: time, lastSeen: time, sessions: 1, activeDays: 1, views: 2, requests: 1, errors: 1 }
const failure = { source: 'client', operation: 'client.error', code: 'TypeError', status: null, stack: 'bundle.js:22:11', sessionId }

async function open(page: Page, hash = 'visitors', beforeLogin?: () => Promise<void>) {
  const requests: ReportQuery[] = []
  let state: IssueCommand['state'] = 'new'
  await page.route('**/api/admin/login', route => route.fulfill({ json: { admin: { id: 'qa', name: 'Администратор' }, accessToken: 'test' } }))
  await page.route('**/api/admin/issue', (route) => {
    state = route.request().postDataJSON().state
    return route.fulfill({ json: { ok: true } })
  })
  await page.route('**/api/admin/report', (route) => {
    const query: ReportQuery = route.request().postDataJSON()
    requests.push(query)
    const { kind } = query
    switch (kind) {
      case 'visitors':
        return route.fulfill({ json: { kind, items: [visitor], more: false } })
      case 'sessions':
        return route.fulfill({ json: {
          kind,
          profile: { summary: visitor, account: null, devices: [], activity: [], links: [], failures: [], first: time, last: time },
          items: [{ actor, id: sessionId, events: 3, first: time, last: time, platform: 'web', errors: 1 }],
          timeline: [{ ...failure, id: 8, createdAt: time, failed: true, bytes: null, durationMs: null }],
          more: false,
          moreEvents: false,
        } })
      case 'issues':
        return route.fulfill({ json: { kind, groups: [{
          ...failure,
          firstSeen: time,
          lastSeen: time,
          eventId: 8,
          releaseCounts: [],
          daily: [],
          hits: 1,
          visitors: 1,
          lastActor: actor,
          state,
          revision: null,
          regressed: false,
        }], more: false } })
      case 'settings':
        return route.fulfill({ json: { kind, enabled: true, retentionDays: 90 } })
      default: return route.abort()
    }
  })
  await page.goto(`#${hash}`)
  await beforeLogin?.()
  await page.getByLabel('Электронная почта').fill('qa@example.invalid')
  await page.getByLabel('Пароль', { exact: true }).fill('test')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByText(/Обновлено в/)).toBeVisible()
  return requests
}

test('login and settings share both palettes and follow system changes only on request', async ({ page }) => {
  const root = page.locator('html')
  const group = page.getByRole('group', { name: 'Тема', exact: true })
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, 'settings', async () => {
    await expect(root).toHaveCSS('background-color', 'rgb(243, 239, 233)')
    await group.getByText('Тёмная').click()
    await expect(root).toHaveCSS('background-color', 'rgb(13, 17, 23)')
    await expect(page.getByRole('button', { name: 'Войти' })).toHaveCSS('background-color', 'rgb(201, 117, 222)')
  })
  const dark = group.getByRole('button', { name: /Космическая Бездна/ })
  const light = group.getByRole('button', { name: /Пыльный Архив/ })
  await expect(dark).toHaveAttribute('aria-pressed', 'true')
  await dark.press('ArrowLeft')
  await expect(light).toBeFocused()
  await expect(root).toHaveAttribute('data-theme', 'light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(light).toHaveAttribute('aria-pressed', 'true')
  await light.press('End')
  await expect(root).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(group.getByRole('button', { name: /Системная/ })).toHaveAttribute('aria-pressed', 'true')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(root).toHaveAttribute('data-theme', 'light')
  await expect(page.locator('meta[name=theme-color]')).toHaveAttribute('content', '#f3efe9')
  const interval = page.getByRole('combobox', { name: /Интервал/ })
  await expect(interval).toContainText('1 минута')
  expect((await interval.boundingBox())!.width).toBeGreaterThan(90)
})

test('visitor identity opens the matching timeline and stack', async ({ page }) => {
  const requests = await open(page)
  await page.getByRole('button', { name: /Гость 923dc47a/ }).click()
  await expect(page.getByText('Сессии посетителя')).toBeVisible()
  expect(requests.at(-1)).toMatchObject({ kind: 'sessions', actor })
  await page.getByRole('button', { name: /2078bc3e ·/ }).click()
  await page.getByRole('button', { name: 'Стек вызовов' }).click()
  await expect(page.getByText(failure.stack)).toBeVisible()
  expect(requests.at(-1)).toMatchObject({ kind: 'sessions', actor, sessionId })
})

test('groups are updated using their version and link to the affected session', async ({ page }) => {
  const requests = await open(page, 'issues')
  const select = page.getByRole('combobox', { name: 'Статус client.error' })
  await select.click()
  const posted = page.waitForRequest('**/api/admin/issue')
  await page.getByRole('option', { name: 'Исправлена' }).click()
  expect((await posted).postDataJSON()).toEqual({ eventId: 8, revision: null, state: 'resolved' })
  await expect(select).toContainText('Исправлена')
  await page.getByRole('button', { name: 'Открыть сессию' }).click()
  await expect(page.getByText('Стек вызовов')).toBeVisible()
  expect(requests.at(-1)).toMatchObject({ kind: 'sessions', actor, sessionId })
})

test('calendar, saved filters and columns survive navigation, exports respect visibility', async ({ page }) => {
  const requests = await open(page)
  await page.getByRole('button', { name: 'Даты', exact: true }).click()
  await page.locator('.grid button.today').click()
  await page.locator('.grid button.today').click()
  await page.getByRole('button', { name: 'Применить' }).click()
  const today = new Date().toISOString().slice(0, 10)
  const range = { from: today, to: today }
  await expect.poll(() => requests.at(-1)?.range).toEqual(range)
  await page.getByRole('button', { name: 'Фильтры' }).click()
  await page.getByLabel('Название набора').fill('Сегодня')
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Действия с отчётом' }).click()
  await page.getByRole('switch', { name: 'Просмотры' }).click()
  for (const format of ['CSV', 'JSON']) {
    const pending = page.waitForEvent('download')
    await page.getByRole('button', { name: new RegExp(format) }).click()
    const file = await pending
    const text = (await (await file.createReadStream()).toArray()).join('')
    expect(text).toContain(id)
    if (format === 'CSV')
      expect(text).not.toContain('Просмотры')
  }
  await page.keyboard.press('Escape')
  await page.locator('a[href="#issues"]').click()
  await page.reload()
  await page.getByRole('button', { name: 'Фильтры' }).click()
  await page.getByRole('button', { name: /Сегодня Посетители/ }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await expect(page.getByText('Просмотры', { exact: true })).toBeHidden()
  expect(requests.at(-1)).toMatchObject({ kind: 'visitors', range })
})

test('a report link restores the selection before loading, search and theme work after reload', async ({ page }) => {
  const requests = await open(page, `sessions?report=${encodeURIComponent(JSON.stringify({ kind: 'sessions', page: 1, days: 7, actor, sessionId }))}`)
  await expect(page.getByText('Стек вызовов')).toBeVisible()
  expect(requests).toEqual([{ kind: 'sessions', page: 1, days: 7, actor, sessionId }])
  await page.keyboard.press('Control+k')
  const input = page.getByPlaceholder('Раздел, действие, имя или ID')
  await input.fill('Настройки')
  await input.press('Enter')
  await page.getByText('Тёмная', { exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.keyboard.press('Control+k')
  await input.fill(id)
  await input.press('Enter')
  await expect(page.getByRole('table')).toBeVisible()
  expect(requests.at(-1)).toMatchObject({ kind: 'visitors', search: id })
})

test('browser history restores a profile between the directory and its timeline, with no identity in the URL or history state', async ({ page }) => {
  const requests = await open(page)
  await page.getByRole('button', { name: /Гость 923dc47a/ }).click()
  await page.getByRole('button', { name: /2078bc3e ·/ }).click()
  await expect(page.getByText('Стек вызовов')).toBeVisible()
  expect(await page.evaluate(() => JSON.stringify([location.href, history.state]))).not.toContain(id)
  await page.goBack()
  await expect(page.getByText('Сессии посетителя')).toBeVisible()
  expect(requests.at(-1)).toMatchObject({ kind: 'sessions', actor })
  expect(requests.at(-1)).not.toHaveProperty('sessionId')
  await page.goBack()
  await expect(page.getByRole('button', { name: /Гость 923dc47a/ })).toBeVisible()
  await page.goForward()
  await expect(page.getByText('Сессии посетителя')).toBeVisible()
  await page.goForward()
  await expect(page.getByText('Стек вызовов')).toBeVisible()
  expect(requests.at(-1)).toMatchObject({ kind: 'sessions', sessionId, actor })
})

test('global lookup opens a session outside the current report dates', async ({ page }) => {
  const requests = await open(page)
  const range = { from: '2026-09-10', to: '2026-09-11' }
  await page.route('**/api/admin/lookup', route => route.fulfill({ json: [{ kind: 'session', id: sessionId, actor, ...range }] }))
  await page.keyboard.press('Control+k')
  await page.getByPlaceholder('Раздел, действие, имя или ID').fill(sessionId)
  await page.getByRole('button', { name: /Сессия · 2026-09-10/ }).click()
  await expect(page.getByText('Стек вызовов')).toBeVisible()
  expect(requests.at(-1)).toMatchObject({ kind: 'sessions', sessionId, actor, range })
})
