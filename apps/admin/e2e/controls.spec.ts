import type { ReportQuery, Visitors } from '@injurka/trip-contract/admin'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const visitors: Visitors = {
  kind: 'visitors',
  items: [{
    guestId: 'aa221134-7338-4838-aa58-7f4e9a80ee71',
    userId: null,
    name: null,
    firstSeen: '2026-09-10T12:30:55.000Z',
    lastSeen: '2026-09-10T12:31:56.000Z',
    sessions: 1,
    activeDays: 1,
    views: 2,
    requests: 1,
    errors: 0,
  }],
  more: false,
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/admin/login', route => route.fulfill({
    json: { admin: { id: 'test-admin', name: 'Администратор' }, accessToken: 'test-token' },
  }))
  await page.route('**/api/admin/report', (route) => {
    const query: ReportQuery = route.request().postDataJSON()
    if (query.kind === 'performance')
      return route.fulfill({ json: { kind: 'performance', operations: [], failures: [] } })
    if (query.kind === 'visitors')
      return route.fulfill({ json: visitors })
    return route.abort()
  })
})

async function login(page: Page, report = 'visitors') {
  await page.goto(`#${report}`)
  await page.getByLabel('Электронная почта').fill('admin@example.invalid')
  await page.getByLabel('Пароль', { exact: true }).fill('test')
  await page.getByRole('button', { name: 'Войти' }).click()
}

test('invalid input keeps focus in the form and the password can be revealed and hidden', async ({ page }) => {
  await page.goto('./')
  const email = page.getByLabel('Электронная почта')
  const password = page.getByLabel('Пароль', { exact: true })
  await email.fill('invalid')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(email).toBeFocused()
  await expect(email).toHaveAttribute('aria-invalid', 'true')
  await password.fill('test')
  await page.getByRole('button', { name: 'Показать пароль' }).click()
  await expect(password).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Скрыть пароль' }).click()
  await expect(password).toHaveAttribute('type', 'password')
})

test('the first request shows placeholders and refresh keeps the current table', async ({ page }) => {
  for (const initial of [true, false]) {
    const pending = Promise.withResolvers<void>()
    await page.route('**/api/admin/report', async (route) => {
      await pending.promise
      await route.fulfill({ json: visitors })
    }, { times: 1 })
    if (initial)
      await login(page)
    else
      await page.getByRole('button', { name: 'Обновить' }).click()
    try {
      await expect(page.getByText('Обновление…')).toBeVisible()
      await expect(page.locator('.skeleton').first()).toBeVisible({ visible: initial })
      await expect(page.getByRole('table')).toBeVisible({ visible: !initial })
    }
    finally {
      pending.resolve()
    }
    await expect(page.getByText(/Обновлено в/)).toBeVisible()
    await expect(page.getByRole('table')).toBeVisible()
  }
})

test('keyboard controls can cancel and commit a sort and switch filters', async ({ page }) => {
  await login(page)
  const sort = page.getByRole('combobox', { name: 'Сортировка' })
  await sort.press('Enter')
  await sort.press('End')
  await sort.press('Escape')
  await expect(sort).toBeFocused()
  await expect(sort).toHaveText('Сначала недавние')
  await sort.press('Enter')
  await sort.press('ArrowDown')
  const report = page.waitForRequest('**/api/admin/report')
  await sort.press('Enter')
  expect((await report).postDataJSON()).toMatchObject({ kind: 'visitors', sort: 'views', page: 1 })
  await expect(sort).toHaveText('По просмотрам')
  const active = page.getByRole('switch', { name: 'Активны за 5 минут' })
  await active.press('Space')
  await expect(active).toBeChecked()
  await page.getByRole('button', { name: '7 дней', exact: true }).press('ArrowRight')
  await expect(page.getByRole('button', { name: '30 дней', pressed: true })).toBeFocused()
})

test('performance options adapt to the selected tab and search can be cleared', async ({ page }) => {
  await login(page, 'performance')
  const sort = page.getByRole('combobox', { name: 'Сортировка' })
  await sort.click()
  await expect(page.getByRole('option')).toHaveCount(2)
  await sort.press('Tab')
  await expect(page.getByRole('listbox')).toBeHidden()
  await page.getByRole('button', { name: 'API и файлы' }).click()
  await sort.click()
  await page.getByRole('option', { name: 'По объёму' }).click()
  await expect(sort).toHaveText('По объёму')
  const search = page.getByRole('searchbox')
  await search.fill('/api/upload')
  await page.getByRole('button', { name: 'Очистить поиск' }).click()
  await expect(search).toHaveValue('')
  await expect(search).toBeFocused()
  await page.getByRole('button', { name: 'Ошибки', exact: true }).click()
  await expect(sort).toBeHidden()
  await expect(page.getByText('Ошибок с такими параметрами нет')).toBeVisible()
})

test('mobile menu returns focus and dropdown fits a short viewport with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 390 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await login(page)
  const menu = page.getByRole('button', { name: 'Меню', exact: true })
  await menu.click()
  await expect(page.getByRole('button', { name: 'Закрыть меню' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toBeFocused()
  const sort = page.getByRole('combobox', { name: 'Сортировка' })
  await sort.click()
  await sort.press('End')
  await expect(page.getByRole('option', { name: 'По сессиям' })).toBeInViewport({ ratio: 0.99 })
  await sort.press('Enter')
  await expect(sort).toHaveText('По сессиям')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('hints appear on hover and close on Escape without stealing focus', async ({ page }) => {
  await login(page)
  const refresh = page.getByRole('button', { name: 'Обновить' })
  await expect(refresh).toBeEnabled()
  await refresh.hover()
  const tooltip = page.locator('.kit-tooltip')
  await expect(tooltip).toHaveText('Обновить')
  await page.keyboard.press('Escape')
  await expect(tooltip).toHaveCount(0)
})
