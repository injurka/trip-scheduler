import type { ReportQuery, Visitor } from '@injurka/trip-contract/admin'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const id = 'a724d0fb-4b04-407e-aa10-3271067e6712'
const sessionId = 'c59701d0-9869-4210-89a8-ec6ec042e357'
const first = '2026-09-10T12:29:30.000Z'
const time = '2026-09-10T12:31:56.000Z'
const environment = { platform: 'web', browser: 'Firefox', os: 'Linux', release: '2.61.0', language: 'ru', timeZone: 'Europe/Moscow', observedAt: time, screen: 'trip-list' }
const account: Visitor = {
  userId: id,
  guestId: null,
  name: 'Иван Орлов',
  avatarUrl: `avatars/${id}/1790256000000-${sessionId}.webp`,
  firstSeen: first,
  lastSeen: time,
  sessions: 1,
  activeDays: 1,
  views: 3,
  requests: 9,
  errors: 0,
  environment: { ...environment, geo: { city: 'Казань', countryCode: 'RU' } },
}
const guest: Visitor = {
  ...account,
  guestId: '37c3f5ba-7eab-413f-89fa-8b2b58aafe0a',
  userId: null,
  name: null,
  avatarUrl: null,
  firstSeen: time,
  views: 1,
  requests: 0,
  environment: { ...environment, platform: 'mobile-web', browser: 'Safari', os: 'iOS', timeZone: 'Asia/Kathmandu', language: 'en', screen: 'explore', geo: { countryCode: 'NP', city: null } },
}
const legacy: Visitor = { ...account, userId: sessionId, name: 'Анна Волкова', avatarUrl: 'https://avatars.githubusercontent.com/u/123', environment: undefined }

async function open(page: Page, items: Visitor[] = [account, guest, legacy]) {
  await page.route('**/api/admin/login', route => route.fulfill({ json: { admin: { id: 'qa', name: 'Администратор' }, accessToken: 'test' } }))
  await page.route('**/image/avatars/**', route => route.fulfill({ path: '../client/icons/icon-96.webp' }))
  await page.route('https://avatars.githubusercontent.com/**', route => route.fulfill({ status: 404 }))
  await page.route('**/api/admin/report', (route) => {
    const query: ReportQuery = route.request().postDataJSON()
    const { kind } = query
    if (kind === 'visitors')
      return route.fulfill({ json: { kind, items, more: false } })
    if ((kind === 'sessions' || kind === 'events') && query.actor) {
      const actor = query.actor
      const visitor = actor.kind === 'guest' ? guest : actor.id === id ? account : legacy
      if (kind === 'events') {
        const event = {
          id: 8,
          userId: visitor.userId,
          guestId: visitor.guestId,
          sessionId,
          occurredAt: time,
          createdAt: time,
          source: 'client',
          operation: 'page.view',
          screen: visitor.environment?.screen,
          platform: visitor.environment?.platform,
          failed: false,
          bytes: null,
          durationMs: null,
        }
        return route.fulfill({ json: { kind, visitor, sessions: [], items: [event], more: false } })
      }
      return route.fulfill({ json: {
        kind,
        profile: {
          summary: visitor,
          account: visitor.userId ? { trips: 12, activities: 240, participants: 3, storageBytes: 120000000, aiRequests: 6, tokens: 34500 } : null,
          registeredAt: visitor.userId ? '2025-11-12T12:00:00.000Z' : null,
          devices: visitor.environment ? [{ ...visitor.environment, last: time }] : [],
          activity: [{ day: time.slice(0, 10), events: visitor.requests + visitor.views, views: visitor.views, errors: 0 }],
          links: [],
          failures: [],
          first: visitor.firstSeen,
          last: time,
        },
        items: [{ actor, name: visitor.name, id: sessionId, events: visitor.views + visitor.requests, first: visitor.firstSeen, last: time, platform: visitor.environment?.platform, errors: 0 }],
        timeline: [],
        more: false,
        moreEvents: false,
      } })
    }
    return route.abort()
  })
  await page.goto('#visitors')
  await page.getByLabel('Электронная почта').fill('qa@example.invalid')
  await page.getByLabel('Пароль', { exact: true }).fill('test')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('table')).toBeVisible()
}

test('avatar and last device are consistent from directory to profile to journal', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page)
  const photo = page.locator(`img[src^="/image/${account.avatarUrl}"]`)
  await expect(photo).toHaveAttribute('referrerpolicy', 'no-referrer')
  await expect(photo).toHaveAttribute('src', `/image/${account.avatarUrl}?w=112&h=112&fmt=webp`)
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  await expect(page.locator('[data-initials="АВ"]')).toBeVisible()
  await expect(page.getByText('Русский')).toBeVisible()
  const credit = page.getByRole('link', { name: 'DB-IP' })
  await expect(credit).toHaveAttribute('href', 'https://db-ip.com/')
  await expect(credit).toHaveAttribute('rel', 'noopener noreferrer')
  await expect(page.getByRole('row', { name: /Иван Орлов/ })).toContainText(/Казань\s*Россия/)
  await expect(page.getByRole('row', { name: /Гость/ })).toContainText('Непал')
  await expect(page.getByRole('row', { name: /Анна Волкова/ }).locator('[data-label="Место по IP"]')).toHaveText('—')
  await page.getByRole('button', { name: /Иван Орлов/ }).press('Enter')
  await expect(credit).toBeVisible()
  await expect(page.getByText('Казань')).toBeVisible()
  await expect(page.getByText('Россия')).toBeVisible()
  await expect(page.getByText('Europe/Moscow', { exact: false })).toBeVisible()
  await expect(page.getByText(/15:31 UTC\+3/)).toBeVisible()
  await expect(page.getByText('Список поездок')).toBeVisible()
  await expect(page.getByText('2026-09-10', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Журнал посетителя' }).click()
  await expect(page.getByRole('button', { name: 'Все посетители' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Иван Орлов · a724d0fb/ })).toBeVisible()
  await expect(photo).toBeVisible()
  await expect(credit).toBeVisible()
  await expect(page.getByText('Казань')).toBeVisible()
  await expect(page.getByText('Россия')).toBeVisible()
  await expect(page.getByText(/Firefox · Linux/)).toBeVisible()
  await expect(page.getByText(/15:31 UTC\+3/)).toBeVisible()
})

test('guest retains the same mosaic on mobile, old reports need no location or image', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await open(page)
  const picture = page.locator('.mosaic')
  const pattern = () => picture.locator('i').evaluateAll(cells => cells.map(c => c.className))
  const original = await pattern()
  expect(original).toHaveLength(25)
  await page.getByRole('button', { name: /Гость 37c3f5ba/ }).click()
  await expect(page.getByText('Непал', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'DB-IP' })).toBeVisible()
  await expect(page.getByText(/18:16 UTC\+5:45/)).toBeVisible()
  await expect(page.getByText('Английский')).toBeVisible()
  expect(await pattern()).toEqual(original)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await page.getByRole('button', { name: 'К списку посетителей' }).click()
  await page.getByRole('button', { name: /Анна Волкова/ }).click()
  await expect(page.getByText('Данные об устройстве не получены.')).toBeVisible()
  await expect(page.locator('[data-initials="АВ"]')).toBeVisible()
  await expect(page.getByText('Часовой пояс устройства')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'DB-IP' })).toHaveCount(0)
})

test('the directory omits empty GeoIP data without inferring a location from the time zone', async ({ page }) => {
  await open(page, [{ ...account, environment: { ...environment, geo: null } }, legacy])
  await expect(page.getByText('Europe/Moscow')).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'Место по IP' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'DB-IP' })).toHaveCount(0)
})

test('CSV only includes the visitor location when its column is visible', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Фильтры' }).click()
  const name = page.getByLabel('Название набора')
  await name.fill('Посетители')
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click()
  await expect(name).toBeFocused()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Действия с отчётом' }).click()
  async function csv() {
    const pending = page.waitForEvent('download')
    await page.getByRole('button', { name: /CSV/ }).click()
    const stream = await (await pending).createReadStream()
    return (await stream.toArray()).join('')
  }
  expect(await csv()).toContain('Казань Россия')
  await page.getByRole('switch', { name: 'Место по IP' }).click()
  const hidden = await csv()
  expect(hidden).toContain(id)
  expect(hidden).not.toMatch(/Место по IP|Казань|Россия|Непал/)
})
