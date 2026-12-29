import type { ReportQuery, Visitor, VisitorPlace } from '@injurka/trip-contract/admin'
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
  environment: { ...environment, geo: { city: 'Казань', countryCode: 'RU', observedAt: time } },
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
  environment: { ...environment, platform: 'mobile-web', browser: 'Safari', os: 'iOS', timeZone: 'Asia/Kathmandu', language: 'en', screen: 'explore', geo: { countryCode: 'NP', city: null, observedAt: time } },
}
const legacy: Visitor = { ...account, userId: sessionId, name: 'Анна Волкова', avatarUrl: 'https://avatars.githubusercontent.com/u/123', environment: undefined }
const history: VisitorPlace[] = [
  { countryCode: 'RU', city: 'Казань', firstSeen: first, observedAt: time, center: { lat: 55.8, lng: 49.1 } },
  { countryCode: 'MY', city: 'Ипох', firstSeen: '2026-09-07T08:13:00Z', observedAt: '2026-09-08T11:24:00Z', center: { lat: 4.6, lng: 101.1 } },
  { countryCode: 'MY', city: 'Куала-Лумпур', firstSeen: '2026-09-05T05:10:00Z', observedAt: '2026-09-06T09:00:00Z', center: { lat: 3.14, lng: 101.69 } },
  { countryCode: 'SG', city: 'Сингапур', firstSeen: '2026-09-03T11:30:00Z', observedAt: '2026-09-04T16:30:00Z', center: { lat: 1.29, lng: 103.85 } },
  { countryCode: 'RU', city: 'Казань', firstSeen: '2026-09-02T18:12:00Z', observedAt: '2026-09-02T18:42:00Z', center: { lat: 55.8, lng: 49.1 } },
]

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
      const geo = visitor.environment?.geo
      const places = visitor === account ? history : geo ? [{ ...geo, firstSeen: time, center: null }] : []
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
        return route.fulfill({ json: { kind, visitor, sessions: [{ id: sessionId, firstSeen: first, lastSeen: time, geo, views: 1, requests: 1, errors: 0 }], items: [event], more: false } })
      }
      return route.fulfill({ json: {
        kind,
        profile: {
          summary: visitor,
          geography: places.length ? { history: places, more: false } : undefined,
          account: visitor.userId ? { trips: 12, activities: 240, participants: 3, storageBytes: 120000000, aiRequests: 6, tokens: 34500 } : null,
          registeredAt: visitor.userId ? '2025-11-12T12:00:00.000Z' : null,
          devices: visitor.environment ? [{ ...visitor.environment, last: time }] : [],
          activity: [{ day: time.slice(0, 10), events: visitor.requests + visitor.views, views: visitor.views, errors: 0 }],
          links: [],
          failures: [],
          first: visitor.firstSeen,
          last: time,
        },
        items: [{ actor, geo, name: visitor.name, id: sessionId, events: visitor.views + visitor.requests, first: visitor.firstSeen, last: time, platform: visitor.environment?.platform, errors: 0 }],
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
  await expect(page.locator('.last-place')).toContainText('Казань Россия')
  await expect(page.locator('.last-place time')).toHaveAttribute('datetime', time)
  await expect(page.locator('td[data-label="Место по IP"]')).toContainText('Казань Россия')
  await expect(page.getByText('Europe/Moscow', { exact: false })).toBeVisible()
  await expect(page.getByText(/15:31 UTC\+3/)).toBeVisible()
  await expect(page.getByText('Список поездок')).toBeVisible()
  await expect(page.getByText('2026-09-10', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Журнал посетителя' }).click()
  await expect(page.getByRole('button', { name: 'Все посетители' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Иван Орлов · a724d0fb/ })).toBeVisible()
  await expect(photo).toBeVisible()
  await expect(credit).toBeVisible()
  await expect(page.locator('.last-place')).toContainText('Казань Россия')
  await page.getByRole('button', { name: /Последние сессии/ }).click()
  await expect(page.locator('.sessions [data-label="Место по IP"]')).toContainText('Казань Россия')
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
  await expect(page.locator('.last-place')).toContainText('Непал')
  await expect(page.getByText(/на карте показана только страна/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'На карте · Непал' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'DB-IP' })).toBeVisible()
  await expect(page.getByText(/18:16 UTC\+5:45/)).toBeVisible()
  await expect(page.getByText('Английский')).toBeVisible()
  expect(await pattern()).toEqual(original)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await page.getByRole('button', { name: 'К списку посетителей' }).click()
  await page.getByRole('button', { name: /Анна Волкова/ }).click()
  await expect(page.getByText('Данные об устройстве не получены.')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Карта посещений' })).toHaveCount(0)
  await expect(page.locator('[data-initials="АВ"]')).toBeVisible()
  await expect(page.getByText('Часовой пояс устройства')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'DB-IP' })).toHaveCount(0)
})

test('links repeated city visits to one marker, supports zoom and opens session location', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: /Иван Орлов/ }).click()
  const map = page.getByRole('group', { name: 'Карта посещений' })
  const visits = page.getByRole('list', { name: 'История мест' })
  await expect(visits.getByRole('button')).toHaveCount(5)
  await expect(map.getByRole('button', { name: /На карте ·/ })).toHaveCount(2)
  await expect(map.getByRole('button', { name: /Места рядом \(3\)/ })).toBeVisible()
  await visits.getByRole('button', { name: /Ипох/ }).click()
  await expect(map.getByRole('button', { name: /Ипох/ })).toHaveAttribute('aria-pressed', 'true')
  const svg = map.locator('.atlas > svg')
  const initial = await svg.getAttribute('viewBox')
  await map.getByRole('button', { name: 'Приблизить место' }).click()
  await expect(svg).not.toHaveAttribute('viewBox', initial!)
  await map.getByRole('button', { name: 'Показать все места' }).click()
  await expect(svg).toHaveAttribute('viewBox', initial!)
  await map.getByRole('button', { name: /Казань/ }).click()
  await expect(visits.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: /c59701d0 ·/ }).click()
  await expect(page.locator('.session-location')).toContainText('Казань Россия')
  await expect(page.locator('.session-location time')).toHaveAttribute('datetime', time)
})

test('a phone map groups close targets and selects one of the cities without zooming', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 })
  await open(page)
  await page.getByRole('button', { name: /Иван Орлов/ }).click()
  const map = page.getByRole('group', { name: 'Карта посещений' })
  const cluster = map.getByRole('button', { name: /Места рядом \(3\)/ })
  await expect(cluster).toBeVisible()
  const pins = map.getByRole('button', { name: /На карте ·/ })
  await expect(pins).toHaveCount(2)
  expect(await pins.evaluateAll(([first, second]) => {
    const a = first.getBoundingClientRect()
    const b = second.getBoundingClientRect()
    return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom
  })).toBe(true)
  await cluster.click()
  const picker = page.getByRole('dialog', { name: 'Места на карте' })
  await picker.getByRole('button', { name: /^Куала-Лумпур/ }).click()
  await expect(picker).toHaveCount(0)
  await expect(cluster).toHaveAttribute('aria-pressed', 'true')
  const visits = page.getByRole('list', { name: 'История мест' })
  await expect(visits.getByRole('button', { name: /Куала-Лумпур/ })).toHaveAttribute('aria-pressed', 'true')
  await cluster.press('Enter')
  await expect(picker).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(cluster).toBeFocused()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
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

test('history restores the right visitor after opening another profile from the directory', async ({ page }) => {
  const requests: ReportQuery[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/api/admin/report'))
      requests.push(request.postDataJSON())
  })
  await open(page)
  await page.getByRole('button', { name: /Иван Орлов/ }).click()
  await page.getByRole('button', { name: 'К списку посетителей' }).click()
  await page.getByRole('button', { name: /Анна Волкова/ }).click()
  await expect(page.locator('.visitor-profile')).toContainText('Анна Волкова')
  const count = requests.length
  await page.goBack()
  await expect(page.getByRole('button', { name: /Иван Орлов/ })).toBeVisible()
  await page.goBack()
  await expect(page.locator('.visitor-profile')).toContainText('Иван Орлов')
  expect(requests.slice(count)).toMatchObject([{ kind: 'visitors' }, { kind: 'sessions', actor: { id } }])
})
