import type { ContentPost, ContentQuery, ContentReport, ContentTrip, ReportQuery, SessionsReport } from '@injurka/trip-contract/admin'
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

type Query = Extract<ReportQuery, { kind: 'sessions' }>
const actor = { kind: 'user', id: '14848476-ed4a-4b1f-b914-a1de5e739293' } as const
const guest = { kind: 'guest', id: 'd04188ac-79f1-4ba6-b5ac-f8411bf38d39' } as const
const sessionId = 'c59701d0-9869-4210-89a8-ec6ec042e357'
const firstSeen = '2026-12-26T14:00:00Z'
const lastSeen = '2026-12-29T08:18:41Z'
const totals = { users: 0, guests: 1, views: 3, lastSeen }
const trip: ContentTrip = {
  ...totals,
  kind: 'trip',
  id: 'f3221add-bef6-4643-91cb-0e05003812b9',
  title: 'Выходные в Токио',
  visibility: 'public',
  status: 'planned',
  createdAt: firstSeen,
  days: 7,
  participants: 2,
  activities: 27,
}
const post: ContentPost = {
  ...totals,
  kind: 'post',
  id: '154b5cd3-fb41-4b4c-9d8b-2652fdd7aebc',
  title: 'Как доехать до Никко',
  status: 'completed',
  createdAt: firstSeen,
  likes: 8,
  saves: 4,
  comments: 2,
}

function contentReport({ tab, id, scope, page }: ContentQuery): ContentReport {
  const item = tab === 'trips' ? trip : post
  const report: ContentReport = {
    totals,
    count: 1,
    owner: { name: 'Ирина Волкова', id: actor.id },
    more: false,
    items: [],
    viewers: [{ actor: guest, name: null, firstSeen, lastSeen, views: 3, sessionId }],
  }
  if (scope === 'owner') {
    report.viewers = []
    report.totals = { users: 0, guests: 0, views: 0, lastSeen: null }
  }
  if (tab === 'profile')
    return report
  if (!id) {
    report.items = [item]
    report.more = page === 1
    return report
  }
  if (id !== item.id)
    return report
  report.selected = item
  if (tab === 'trips') {
    report.popularity = {
      sections: [
        { ...totals, screen: 'map', views: 19 },
        { ...totals, screen: 'day', users: 4, views: 12 },
      ],
      days: Array.from({ length: 7 }, (_, index) => ({
        ...totals,
        id: String(index),
        number: index + 1,
        title: index === 0 ? 'Асакуса' : 'Маршрут',
        date: null,
        activities: 3,
      })),
      moreDays: false,
    }
  }
  return report
}

async function start(page: Page, content?: ContentQuery) {
  const queries: Query[] = []
  await page.addInitScript(() => {
    sessionStorage.setItem('trip-scheduler.admin.session', JSON.stringify({ admin: { id: 'test', name: 'Тест' }, accessToken: 'test' }))
  })
  await page.route('**/api/admin/report', (route) => {
    const query: Query = route.request().postDataJSON()
    queries.push(query)
    const report: SessionsReport = { kind: 'sessions', items: [], timeline: [], more: false, moreEvents: false }
    if (query.content)
      report.content = contentReport(query.content)
    return route.fulfill({ json: report })
  })
  const query: Query = { kind: 'sessions', days: 7, page: 1, actor, content }
  await page.goto(`#sessions?report=${encodeURIComponent(JSON.stringify(query))}`)
  await expect(page.getByRole('group', { name: 'Карточка аккаунта' })).toBeVisible()
  return queries
}

test('opens profile viewers, distinguishes guests, resumes the source and changes audience', async ({ page }) => {
  const queries = await start(page)
  await page.getByRole('button', { name: 'Кто заходил' }).click()
  await expect(page.getByRole('heading', { name: 'Кто заходил в профиль' })).toBeVisible()
  expect(queries.at(-1)?.content).toEqual({ tab: 'profile', scope: 'others', page: 1 })
  await page.getByRole('button', { name: 'Сессия посетителя d04188ac' }).click()
  await expect(page.getByText('Хронология сессии').first()).toBeAttached()
  await expect.poll(() => queries.at(-1)?.sessionId).toBe(sessionId)
  expect(queries.at(-1)?.actor).toEqual(guest)
  await page.getByRole('button', { name: 'К аудитории автора' }).click()
  await page.getByRole('button', { name: /Гость · d04188ac/ }).click()
  await expect(page.getByRole('group', { name: 'Карточка аккаунта' })).toHaveCount(0)
  await page.getByRole('button', { name: 'К аудитории автора' }).click()
  await page.getByRole('button', { name: 'Только автор' }).click()
  await expect(page.getByText('Просмотров по выбранным условиям нет')).toBeVisible()
  expect(queries.at(-1)?.content?.scope).toBe('owner')
})

test('trip ranks, catalogue pagination, posts and viewer links fit a small screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const queries = await start(page, { tab: 'trips', scope: 'others', page: 2 })
  await page.getByRole('button', { name: trip.title }).click()
  await expect(page.getByText('День 1 · Асакуса')).toBeVisible()
  expect(queries.at(-1)?.content).toMatchObject({ id: trip.id, page: 1 })
  const section = page.locator('.ranking').first().getByRole('listitem').first()
  await expect(section).toContainText('Карта')
  await page.getByRole('button', { name: 'По посетителям' }).click()
  await expect(section).toContainText('План дня')
  await page.getByRole('button', { name: /Показать все · 7/ }).click()
  await expect(page.getByText('День 7 · Маршрут')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('button', { name: 'К поездкам автора' }).click()
  await expect(page.getByText('Страница 2')).toBeVisible()
  await page.getByRole('button', { name: 'Сегодня' }).click()
  await expect(page.getByText('Страница 1')).toBeVisible()
  expect(queries.at(-1)?.days).toBe(1)
  await page.getByRole('button', { name: 'Посты', exact: true }).click()
  await page.getByRole('button', { name: post.title }).click()
  await expect(page.getByText(/Лайков · 8 · Сохранений · 4 · Комментариев · 2/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Кто открывал пост' })).toBeVisible()
  await page.getByRole('combobox', { name: 'Чьи просмотры' }).click()
  await page.getByRole('option', { name: 'Только автор', exact: true }).click()
  await expect.poll(() => queries.at(-1)?.content).toEqual({ tab: 'posts', id: post.id, page: 1, scope: 'owner' })
  await expect(page.getByText('Просмотров по выбранным условиям нет')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('unavailable trip link does not fall back to another item or an unrelated audience', async ({ page }) => {
  await start(page, { tab: 'trips', scope: 'all', page: 1, id: post.id })
  await expect(page.getByText(/У этого автора нет такого материала/)).toBeVisible()
  await expect(page.getByText(/Гость ·/)).toHaveCount(0)
  await page.getByRole('button', { name: 'К поездкам автора' }).click()
  await expect(page.getByRole('button', { name: trip.title })).toBeVisible()
})

test('account tabs stay in place when session controls disappear', async ({ page }) => {
  await start(page)
  const tabs = page.getByRole('group', { name: 'Карточка аккаунта' })
  const sessions = page.getByRole('button', { name: 'Все сессии' })
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(sessions).toBeVisible()
    const position = () => tabs.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const panel = el.parentElement!.getBoundingClientRect()
      return [Math.round(rect.left - panel.left), Math.round(rect.top - panel.top)]
    })
    const initial = await position()
    if (width === 1440)
      expect(await sessions.evaluate(el => el.getBoundingClientRect().left)).toBeGreaterThanOrEqual(await tabs.evaluate(el => el.getBoundingClientRect().right))
    for (const name of ['Кто заходил', 'Поездки', 'Посты', 'Активность']) {
      const tab = tabs.getByRole('button', { name })
      await tab.click()
      await expect(tab).toHaveAttribute('aria-pressed', 'true')
      expect(await position()).toEqual(initial)
    }
  }
})
