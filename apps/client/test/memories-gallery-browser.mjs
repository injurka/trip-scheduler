import assert from 'node:assert/strict'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { chromium } from 'playwright'
import AutoImport from 'unplugin-auto-import/vite'
import { build } from 'vite'

const mocks = {
  'gallery-fixture': `
    import { createApp, h, ref } from 'vue'
    import { createPinia } from 'pinia'
    import { addCollection } from '@iconify/vue'
    import icons from '~/assets/icons-bundle.json'
    import '~/assets/scss/normalize.scss'
    import '~/assets/scss/global.scss'
    import '~/assets/scss/atomic.scss'
    import Gallery from '~/components/04.features/trip-info/trip-sections/memories-section/ui/memories-section.vue'
    import { setDatabaseService } from '~/plugins/request/lib/service'
    import { createRouter, createWebHistory, RouterView } from 'vue-router'
    import { AsyncStateWrapper } from '~/components/02.shared/async-state-wrapper'
    import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
    import { useTripInfoView } from '~/components/05.modules/trip-info/composables/use-trip-info-view'
    addCollection(icons)
    document.documentElement.dataset.theme = 'light'
    window.useToast = () => ({ info() {}, add() {} })
    const days = [
      '🛫 Прилёт в город и прогулка по старому кварталу',
      '🌆 Вечерняя прогулка по набережной и ужин с видом на город',
      '🏙️ Огни большого города',
      '🏮 Уличный фестиваль фонарей',
      '🏖️ Пляж и поездка на побережье',
    ].map((title, i) => ({ id: String(i), title, date: '2026-11-' + (i + 18) }))
    function makeMemories(counts) {
      const memories = counts.flatMap((count, day) =>
        Array.from({ length: count }, (_, i) => {
          const id = day + '-' + i
          const url = 'https://localhost/media/' + id
          return {
            id, tripId: window.plan.currentTripId,
            timestamp: window.plan.days[day] ? window.plan.days[day].date + 'T12:00:00Z' : null,
            rating: day === 4 && i >= 96 ? 4 + i % 2 : 3,
            imageId: id, image: { id, url: url + '.jpg', variants: {
              small: url + '-s.jpg', medium: url + '-m.jpg', large: url + '-l.jpg'
            } },
          }
        }))
      memories.push({ id: 'note', timestamp: '2026-12-01T12:00:00Z' })
      return memories
    }
    window.makeMemories = makeMemories
    window.calls = []
    window.read = () => makeMemories([9, 30, 57, 4, 122, 2])
    setDatabaseService({
      memories: { getByTripId(id) {
        window.calls.push(id)
        return window.read(id)
      } },
      trips: { getByIdWithDays: id => ({
        id, days: days.map(day => ({ ...day, tripId: id, activities: [] })),
        sections: [{ id: 'gallery-' + id, type: 'memories', tripId: id }],
      }) },
    })
    const mounted = ref(true)
    window.mountGallery = value => { mounted.value = value }
    const trip = {
      setup() {
        const { resolvedSectionId } = useTripInfoView()
        const { plan, memories, ui } = useModuleStore(['plan', 'memories', 'ui'])
        window.plan = plan
        window.memories = memories
        return () => h(AsyncStateWrapper, { loading: plan.isLoading, data: plan.trip, error: plan.fetchError }, {
          success: () => mounted.value && resolvedSectionId.value === 'gallery-' + plan.trip.id
            ? h(Gallery, { readonly: ui.isViewMode })
            : h('div', 'План'),
        })
      },
    }
    const router = createRouter({ history: createWebHistory(), routes: [
      { path: '/trip/:id', name: 'trip-info', component: trip },
    ] })
    window.router = router
    createApp(RouterView).use(createPinia()).use(router).mount('#app')
  `,
  '~/shared/services/telemetry/content': 'export const useContentView = () => {}',
  '~/shared/composables/use-toast': 'export const useToast = () => window.useToast()',
  '~/shared/composables/use-store': `
    import { reactive, ref } from 'vue'
    export const useAppStore = () => ({ layout: reactive({ isHeaderVisible: ref(true) }) })
  `,
  '~/components/01.kit/kit-map': 'export const KitMap = {}',
  '~/shared/services/trpc/trpc.service': 'export const trpc = { image: { getMetadata: { query: async () => null } } }',
  '~/shared/lib/env': 'export const SERVER_URL = \'https://localhost\', isMobileApp = false, isTauri = false',
  '~/shared/lib/url': 'export const resolveApiUrl = url => url, stripAuthTokenFromUrl = url => url',
  '~/shared/store/auth.store': 'export const useAuthStore = () => ({})',
  '~/shared/store/offline.store': 'export const useOfflineStore = () => ({ isTripCached: id => id === "cached", getSavedTripMemories: () => window.makeMemories([2]) })',
  '~/shared/lib/connectivity': 'export const useConnectivity = () => ({ isOnline: { value: true } }), isAppOnline = () => true, requireAppOnline = () => {}',
}

async function setup(browser, output, mobile = false) {
  const page = await browser.newPage(mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1400, height: 820 } })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => {
    errors.push(error.message)
    console.error(error.message)
  })
  await page.route('**/*', (route) => {
    if (route.request().resourceType() === 'image') {
      const [, day, index] = route.request().url().match(/media\/(\d+)-(\d+)/) ?? ['', 0, 0]

      return route.fulfill({
        contentType: 'image/svg+xml',
        body: `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450"><rect width="100%" height="100%" fill="hsl(${(Number(day) * 55 + 200) % 360} 45% 45%)"/><text x="50%" y="55%" font-family="sans-serif" font-size="68" text-anchor="middle" fill="white">${Number(day) + 1} · ${Number(index) + 1}</text></svg>`,
      })
    }

    return route.fulfill({ contentType: 'text/html', body: '<meta name="viewport" content="width=device-width, initial-scale=1"><div id="app"></div>' })
  })
  await page.goto('https://localhost/trip/A?section=gallery')
  await page.evaluate(() => {
    localStorage.setItem('auth_user', JSON.stringify({ id: 'simulated' }))
    const keys = caches.keys.bind(caches)
    window.checks = 0
    caches.keys = () => {
      window.checks++

      return keys()
    }
  })
  await page.addStyleTag({ content: output.find(file => file.fileName.endsWith('.css')).source })
  await page.addScriptTag({ type: 'module', content: output.find(file => file.isEntry).code })
  await page.locator('.open-media').first().waitFor()

  return { page, errors }
}

async function checkGallery(browser, output, fullscreen) {
  const { page, errors } = await setup(browser, output)
  const groups = page.locator('.gallery-group')
  const toggle = index => groups.nth(index).locator('.chip-toggle-btn').click()
  await page.getByLabel('Крупная сетка', { exact: true }).click()

  if (fullscreen)
    await page.getByLabel('На весь экран', { exact: true }).click()

  assert.equal(await groups.count(), 6)
  assert((await page.locator('.photo-card').count()) < 50)

  // Even a long collapsed day must not delay the headers or the next day's images.
  for (const index of [0, 1, 2])
    await toggle(index)

  await toggle(3)
  await toggle(4)
  await groups.nth(5).locator('.photo-card').first().waitFor()
  assert.equal(await page.locator('.is-collapsed .photo-card').count(), 0)
  await toggle(4)
  await groups.nth(4).locator('img.image').first().waitFor()
  await page.waitForFunction(() => {
    const image = document.querySelectorAll('.gallery-group')[4].querySelector('img.image')

    return image?.naturalWidth > 0 && image.style.opacity === '1'
  })
  assert((await groups.nth(4).locator('.photo-card').count()) < 50)
  const trigger = page.locator('.filter-trigger')
  const options = page.getByRole('menuitemradio')
  await trigger.click()
  await options.first().waitFor()
  assert.equal(await options.count(), 7)
  assert.match(await options.first().textContent(), /224 фото/)
  assert.match(await options.last().textContent(), /Без даты/)
  await options.nth(5).click()
  await groups.nth(1).waitFor({ state: 'detached' })
  await page.locator('.photo-card').first().waitFor()
  assert((await page.locator('.photo-card').count()) < 50)
  assert.equal(await page.locator('.count-badge').textContent(), '122 фото')
  assert.match(await page.locator('.starred-badge').textContent(), /26 с оценкой 4–5/)

  if (!fullscreen) {
    await page.addStyleTag({ content: '#app {max-width: 1000px; margin: 20px auto; padding: 0 12px}' })
    await toggle(0)
    await page.locator('.photos-grid').waitFor({ state: 'hidden' })

    for (const width of [1400, 768, 760, 600, 460, 400, 390, 320]) {
      await page.setViewportSize({ width, height: 820 })
      await page.evaluate(w => document.documentElement.dataset.theme = w === 768 ? 'dark' : 'light', width)
      assert(await page.locator('.group-title').evaluate(el => el.scrollWidth <= el.clientWidth), `Date clipped at ${width}px`)
      assert(await trigger.evaluate(el => el.scrollWidth <= el.clientWidth), `Day selector overflow at ${width}px`)
      await trigger.click()
      await options.nth(5).waitFor()
      assert.equal(await options.nth(5).getAttribute('aria-checked'), 'true')
      assert.match(await options.nth(5).textContent(), /22 ноября/)
      assert.match(await options.nth(5).textContent(), /122 фото/)

      if (process.env.PREVIEW_DIR)
        await page.locator('.gallery-day-menu').screenshot({ path: `${process.env.PREVIEW_DIR}/gallery-${width}.png`, animations: 'disabled' })

      const menu = page.locator('.gallery-day-menu')
      assert(await menu.evaluate(el => el.scrollWidth <= el.clientWidth))
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth))
      await page.keyboard.press('Escape')
      await menu.waitFor({ state: 'detached' })

      if (process.env.PREVIEW_DIR) {
        await page.screenshot({ path: `${process.env.PREVIEW_DIR}/gallery-${width}-header.png`, animations: 'disabled', clip: { x: 0, y: 0, width, height: 190 } })
      }
    }

    await page.setViewportSize({ width: 1400, height: 820 })
    await trigger.focus()
    await page.keyboard.press('Enter')
    await options.first().waitFor()
    await page.keyboard.press('Escape')
    await options.first().waitFor({ state: 'detached' })
    await page.locator('.filter-trigger:focus').waitFor()
    await page.keyboard.press('Tab')
    assert(await page.locator('.rating-range').evaluate(el => el === document.activeElement))
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Enter')
    await options.first().waitFor()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await options.first().waitFor({ state: 'detached' })
    assert.match(await trigger.textContent(), /Без даты/)
    assert.equal(await page.locator('.count-badge').textContent(), '2 фото')
    await trigger.click()
    await options.nth(5).click()
    await page.locator('.rating-range').fill('5')
    await page.locator('.starred-badge').waitFor({ state: 'detached' })
    assert.equal(await page.locator('.count-badge').textContent(), '13 фото')
    await trigger.click()
    assert.match(await options.first().textContent(), /13 фото/)
    assert.match(await options.nth(1).textContent(), /0 фото/)
  }

  assert.deepEqual(errors, [])
  await page.close()
}

async function changeTrip(page, id, counts) {
  await page.evaluate(({ id, counts }) => {
    window.read = () => window.makeMemories(counts)
    window.plan.currentTripId = id
  }, { id, counts })
  await page.waitForFunction(trip => window.memories.loadedTripId === trip, id)
}

async function checkRequests(browser, output) {
  const { page, errors } = await setup(browser, output)
  const status = page.locator('.gallery-status')
  await page.evaluate(() => {
    window.read = () => new Promise((resolve, reject) => {
      window.fail = () => reject(new Error('test failure'))
    })

    return window.router.push('/trip/B?section=gallery')
  })
  await page.getByText('Загружаем галерею…').waitFor()
  assert.equal(await page.locator('.photo-card').count(), 0)
  await page.evaluate(() => window.fail())
  await page.getByText('Не удалось загрузить галерею').waitFor()
  assert.equal(await page.locator('.photo-card').count(), 0)
  await page.evaluate(() => {
    window.read = () => []
  })
  await status.getByRole('button', { name: 'Повторить' }).click()
  await page.getByText('В поездке пока нет фото и видео').waitFor()
  assert.doesNotMatch(await status.textContent(), /Добав/)
  await page.evaluate(() => window.mountGallery(false))
  await page.evaluate(() => window.mountGallery(true))
  await status.waitFor()
  assert.deepEqual(await page.evaluate(() => window.calls), ['A', 'B', 'B'])

  await page.evaluate(() => {
    window.read = () => Promise.reject(new Error('simulated outage'))

    return window.router.push('/trip/C?section=gallery')
  })
  await status.getByText('Повторить').waitFor()
  await page.evaluate(() => window.router.push('/trip/C'))
  await page.evaluate(() => {
    window.read = () => window.makeMemories([3])

    return window.router.push('/trip/C?section=gallery')
  })
  await page.locator('.open-media').first().waitFor()
  assert.equal(await page.locator('.open-media').count(), 3)
  assert.deepEqual(await page.evaluate(() => window.calls.slice(-2)), ['C', 'C'])

  // Old success and old error must both lose ownership, including A → B → A.
  await page.evaluate(() => {
    window.deferred = []
    window.read = () => new Promise((resolve, reject) => window.deferred.push({ resolve, reject }))
    window.plan.currentTripId = 'slow'
  })
  await page.waitForFunction(() => window.deferred.length === 1)
  await page.evaluate(() => window.plan.currentTripId = 'slow-2')
  await page.waitForFunction(() => window.deferred.length === 2)
  await page.evaluate(() => window.plan.currentTripId = 'slow')
  await page.waitForFunction(() => window.deferred.length === 3)
  await page.evaluate(() => {
    window.deferred[1].reject(new Error('stale'))
    window.deferred[0].resolve(window.makeMemories([99]))
  })
  assert.match(await status.textContent(), /Загружаем/)
  await page.evaluate(() => window.deferred[2].resolve(window.makeMemories([4])))
  await page.getByText('4 фото', { exact: true }).waitFor()
  await page.locator('.rating-range').fill('5')
  await status.getByText('Сбросить фильтры').click()
  await page.getByText('4 фото', { exact: true }).waitFor()
  await page.evaluate(() => {
    window.read = () => Promise.reject(new Error('offline'))
    window.plan.currentTripId = 'cached'
  })
  await page.getByText('2 фото', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  await page.close()
}

async function checkViewer(browser, output) {
  const { page, errors } = await setup(browser, output)
  const groups = page.locator('.gallery-group')
  const viewer = page.getByRole('dialog', { name: 'Просмотр фото и видео' })
  const counter = page.locator('.viewer-counter')
  await changeTrip(page, 'viewer', [10, 3])
  const play = groups.nth(1).locator('.action-btn').first()
  await play.click()
  await viewer.waitFor()
  assert.match(await counter.textContent(), /19 ноября\s*1 \/ 3/)
  await page.locator('.viewer-close-btn:focus').waitFor()
  await page.keyboard.press('Shift+Tab')
  assert(await page.evaluate(() => !!document.activeElement?.closest('.image-viewer-overlay')))
  await page.keyboard.press('Tab')
  await page.locator('.viewer-close-btn:focus').waitFor()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  assert(await page.evaluate(() => !!document.activeElement?.closest('.image-viewer-overlay')))
  assert.equal(await groups.count(), 2)
  await page.keyboard.press('Enter')
  await viewer.getByLabel('Выбрать качество').click()
  await page.keyboard.press('Escape')
  await viewer.locator('.dropdown-panel').waitFor({ state: 'detached' })
  await viewer.getByLabel('Информация о снимке').click()
  await page.locator('.close-btn-panel:focus').waitFor()
  await page.keyboard.press('Escape')
  await viewer.waitFor()
  await viewer.locator('[aria-label="Информация о снимке"]:focus').waitFor()
  await page.keyboard.press('End')
  assert.match(await counter.textContent(), /3 \/ 3/)
  await page.keyboard.press('ArrowRight')
  assert.match(await counter.textContent(), /1 \/ 3/)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !history.state?.isModal)
  assert(await play.evaluate(el => document.activeElement === el))

  await page.evaluate(() => {
    const list = window.makeMemories([2, 3, 2, 0, 0, 1])
    list[2].rating = 5
    list[5].rating = 1
    list[6].rating = 3
    list.splice(1, 0, { id: 'broken', imageId: 'stale', image: null })
    window.memories.memories = list
  })
  const cards = page.locator('.open-media')
  await cards.nth(1).focus()
  await page.keyboard.press('Enter')
  await viewer.waitFor()
  assert.match(await counter.textContent(), /18 ноября\s*2 \/ 8/)
  assert.match(await page.locator('.slide-wrapper:not([inert]) img.viewer-image').getAttribute('src'), /0-1-l.jpg/)
  await page.keyboard.press('End')
  assert.match(await counter.textContent(), /Без даты\s*8 \/ 8/)
  await page.locator('.viewer-close-btn').click()
  await page.waitForFunction(() => !history.state?.isModal)
  await page.getByLabel('Сортировка', { exact: true }).click()
  await page.getByText('По рейтингу внутри дня ↓').click()
  assert.match(await groups.first().textContent(), /20 ноября/)
  await cards.first().click()
  await viewer.waitFor()
  assert.match(await counter.textContent(), /20 ноября\s*1 \/ 8/)
  assert.match(await viewer.locator('.slide-wrapper:not([inert]) img.viewer-image').getAttribute('src'), /2-1-l.jpg/)
  await page.keyboard.press('ArrowRight')
  assert.match(await viewer.locator('.slide-wrapper:not([inert]) img.viewer-image').getAttribute('src'), /2-0-l.jpg/)
  await page.evaluate(() => window.memories.memories.find(item => item.id === '2-0').rating = 5)
  assert.match(await counter.textContent(), /20 ноября\s*1 \/ 8/)
  assert.match(await viewer.locator('.slide-wrapper:not([inert]) img.viewer-image').getAttribute('src'), /2-0-l.jpg/)
  await page.goBack()
  await viewer.waitFor({ state: 'detached' })
  await page.locator('.open-media').first().click()
  await viewer.waitFor()
  await changeTrip(page, 'empty', [])
  await viewer.waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
  await page.close()
}

async function checkLayers(browser, output, mobile) {
  const { page, errors } = await setup(browser, output, mobile)
  const fullscreen = page.locator('.memories-section.is-fullscreen')
  await page.getByLabel('На весь экран', { exact: true }).click()
  await fullscreen.waitFor()

  for (const selector of ['.filter-trigger', '.sort-group button']) {
    await page.locator(selector).click()
    await page.getByRole('menu').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('menu').waitFor({ state: 'detached' })
    assert(await fullscreen.isVisible())
  }

  await page.locator('.filter-trigger').click()
  await page.getByRole('menu').waitFor()
  await page.goBack()
  await page.getByRole('menu').waitFor({ state: 'detached' })
  assert(await fullscreen.isVisible())

  await fullscreen.evaluate(el => el.scrollTo(0, 1800))
  const groups = page.locator('.gallery-group')
  await groups.nth(1).getByLabel('Показать только этот день').click()
  await page.waitForFunction(() => document.querySelectorAll('.gallery-group').length === 1)
  assert.equal(await fullscreen.evaluate(el => el.scrollTop), 0)
  await page.getByLabel('Фото 1 из 30, 19 ноября').click()
  await page.locator('.viewer-close-btn:focus').waitFor()
  assert.match(await page.locator('.viewer-counter').textContent(), /1 \/ 30/)

  if (process.env.PREVIEW_DIR)
    await page.screenshot({ path: `${process.env.PREVIEW_DIR}/viewer-${mobile ? 'mobile' : 'desktop'}.png`, animations: 'disabled' })

  await page.goBack()
  await page.locator('.image-viewer-overlay').waitFor({ state: 'detached' })
  assert(await fullscreen.isVisible())
  await page.goBack()
  await fullscreen.waitFor({ state: 'detached' })
  assert.equal(page.url(), 'https://localhost/trip/A?section=gallery')
  await page.getByLabel('На весь экран', { exact: true }).click()
  await fullscreen.getByLabel('Перейти к плану дня').click()
  await page.waitForURL('**/trip/A?day=1')
  assert.equal(await page.evaluate(() => !!history.state?.isModal), false)
  await page.goBack()
  await page.getByLabel('На весь экран', { exact: true }).click()
  await fullscreen.locator('.open-media').first().click()
  await page.locator('.viewer-close-btn:focus').waitFor()
  await page.evaluate(() => window.router.push('/trip/D?section=gallery'))
  await page.waitForFunction(() => window.memories.loadedTripId === 'D')
  await page.locator('.image-viewer-overlay').waitFor({ state: 'detached' })
  assert.equal(await fullscreen.count(), 0)
  assert.equal(await page.evaluate(() => document.body.style.overflow), '')
  assert.equal(await page.evaluate(() => document.querySelector('#app').inert), false)
  assert.deepEqual(errors, [])
  await page.close()
}

async function checkScale(browser, output, size) {
  const { page, errors } = await setup(browser, output)
  await changeTrip(page, 'scale', [size, 5])
  const groups = page.locator('.gallery-group')
  const cards = page.locator('.photo-card')
  const firstDay = groups.first()
  await firstDay.locator('.open-media').first().waitFor()
  const initial = await cards.count()
  assert(initial > 0 && initial < 60)
  await firstDay.locator('.chip-toggle-btn').click()
  await groups.nth(1).locator('.open-media').first().waitFor()
  const collapsed = await cards.count()
  assert.equal(collapsed, 5)
  await page.evaluate(() => {
    window.checks = 0
  })
  await groups.nth(1).locator('.open-media').first().click()
  await page.locator('.viewer-close-btn:focus').waitFor()
  await page.waitForFunction(() => window.checks > 0)
  const open = await page.evaluate(() => window.checks)
  assert.equal(open, 1)
  await page.keyboard.press('ArrowRight')
  await page.locator('.thumbnail.active').waitFor()
  const next = await page.evaluate(() => window.checks)
  assert.equal(next, 1)
  process.stdout.write(`Media ${size + 5}, cards ${initial} → ${collapsed}, cache listings ${open} → ${next}\n`)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !history.state?.isModal)
  await firstDay.locator('.action-btn').first().click()
  await page.locator('.viewer-close-btn:focus').waitFor()
  assert.equal((await page.locator('.viewer-counter').textContent()).trim(), `18 ноября 1 / ${size}`)
  await page.keyboard.press('End')
  assert.match(await page.locator('.viewer-counter').textContent(), new RegExp(`${size} / ${size}`))
  await page.getByRole('button', { name: /Далее · 19 ноября/ }).click()
  assert.match(await page.locator('.viewer-counter').textContent(), /19 ноября\s*1 \/ 5/)
  await page.locator('.viewer-close-btn:focus').waitFor()
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => !history.state?.isModal)
  await firstDay.locator('.chip-toggle-btn').click()

  // Reach every row after changing column count in both directions.
  for (const gridSize of ['Мелкая сетка', 'Крупная сетка', 'Обычная сетка']) {
    await page.getByLabel(gridSize, { exact: true }).click()
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await firstDay.getByLabel(`Фото ${size} из ${size}, 18 ноября`).waitFor()
    assert((await cards.count()) < 100)
    await page.evaluate(() => window.scrollTo(0, 0))
    await firstDay.getByLabel(`Фото 1 из ${size}, 18 ноября`).waitFor()
  }

  if (size === 300) {
    await page.evaluate(() => window.scrollTo(0, 1800))
    await firstDay.locator('.chip-toggle-btn').click()
    assert(await firstDay.locator('.chip-toggle-btn').evaluate(el => el.getBoundingClientRect().top >= 0))
    await firstDay.locator('.chip-toggle-btn').click()
    await firstDay.getByLabel('Фото 1 из 300, 18 ноября').waitFor()
  }

  assert.deepEqual(errors, [])
  await page.close()
}

async function checkMedia(browser, output) {
  const { page, errors } = await setup(browser, output, true)
  let attempts = 0
  let videoImages = 0
  await page.route('**/retry.jpg', route => ++attempts === 1 ? route.fulfill({ status: 503 }) : route.fallback())
  page.on('request', (request) => {
    if (request.resourceType() === 'image' && request.url().includes('.mp4'))
      videoImages++
  })
  await page.evaluate(() => {
    const items = window.makeMemories([3])
    items[0].image = { mediaType: 'video', url: '/clip.mp4', variants: { poster: '/poster.jpg' } }
    items[1].image = { url: '/other.mp4?video' }
    items[2].image = { url: '/retry.jpg' }
    window.memories.memories = items
  })
  await page.getByText('1 фото · 2 видео').waitFor()

  if (process.env.PREVIEW_DIR) {
    await page.screenshot({ path: `${process.env.PREVIEW_DIR}/mixed-mobile.png`, animations: 'disabled' })
  }

  assert.equal(await page.locator('.video-badge').count(), 2)
  assert.equal(await page.locator('.photo-card img.image[src="/poster.jpg"]').count(), 1)
  await page.getByRole('button', { name: 'Повторить загрузку изображения' }).click()
  await page.waitForFunction(() => document.querySelector('img.image[src="/retry.jpg"]')?.naturalWidth)
  assert.equal(attempts, 2)
  assert.equal(await page.locator('.image-viewer-overlay').count(), 0)
  await page.getByLabel('Видео 2 из 3, 18 ноября').click()
  await page.locator('.image-viewer-overlay video').waitFor({ state: 'attached' })
  assert.equal(videoImages, 0)
  assert.deepEqual(errors, [])
  await page.close()
}

async function checkOffline(browser, output) {
  const { page, errors } = await setup(browser, output)
  await changeTrip(page, 'offline', [305])
  await page.evaluate(async () => {
    const cache = await caches.open('trip-scheduler-offline-v2-simulated:fixture')
    await cache.put('https://offline.trip-scheduler.local/ready', Response.json({}))
    const match = Cache.prototype.match
    window.matches = []
    Cache.prototype.match = async function (request) {
      if (!String(request).includes('localhost/media/'))
        return match.call(this, request)

      window.matches.push(String(request))
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"/>'

      return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml' } })
    }
    const create = URL.createObjectURL
    const revoke = URL.revokeObjectURL
    window.live = new Set()
    URL.createObjectURL = (data) => {
      const url = create(data)
      window.live.add(url)

      return url
    }
    URL.revokeObjectURL = (url) => {
      window.live.delete(url)
      revoke(url)
    }
  })
  await page.locator('.open-media').first().click()
  await page.waitForFunction(() => document.querySelector('.slide-wrapper:not([inert]) img.viewer-image')?.src.startsWith('blob:'))
  assert(await page.evaluate(() => window.matches.length < 50))
  await page.evaluate(() => window.dispatchEvent(new Event('offline-media-changed')))
  await page.waitForFunction(() => window.checks === 2)
  await page.keyboard.press('End')
  await page.waitForFunction(() => window.matches.some(url => url.includes('0-304-l.jpg')))
  await page.waitForFunction(() => document.querySelector('.thumbnail.active img')?.src.startsWith('blob:'))
  assert(await page.evaluate(() => window.live.size > 0 && window.live.size < 50))
  await page.evaluate(() => {
    localStorage.removeItem('auth_user')
    window.dispatchEvent(new Event('tracking-owner-changed'))
  })
  await page.waitForFunction(() => window.live.size === 0)
  await page.locator('.image-viewer-overlay img[src^="blob:"]').first().waitFor({ state: 'detached' })
  await page.evaluate(() => {
    localStorage.setItem('auth_user', JSON.stringify({ id: 'simulated' }))
    window.dispatchEvent(new Event('tracking-owner-changed'))
  })
  await page.waitForFunction(() => window.live.size > 0)
  await page.keyboard.press('Home')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => window.live.size === 0)
  assert.deepEqual(errors, [])
  await page.close()
}

async function checkLongMenu(browser, output) {
  const { page, errors } = await setup(browser, output)
  await page.evaluate(() => {
    window.plan.days = Array.from({ length: 25 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      title: `День ${i + 1}`,
    }))
    window.memories.memories = window.makeMemories(Array.from({ length: 25 }).fill(1))
  })
  const trigger = page.locator('.filter-trigger')
  await trigger.click()
  await page.getByRole('menuitemradio').nth(23).click()
  await trigger.click()
  await page.waitForFunction(() => {
    const menu = document.querySelector('.gallery-day-menu')?.getBoundingClientRect()
    const active = document.querySelector('.day-option[aria-checked="true"]')?.getBoundingClientRect()

    return menu && active && active.top >= menu.top && active.bottom <= menu.bottom
  })
  assert.deepEqual(errors, [])
  await page.close()
}

async function testGallery() {
  const { output } = await build({
    configFile: false,
    logLevel: 'error',
    css: { preprocessorOptions: { scss: { additionalData: '@use "~/assets/scss/_setup.scss" as *;' } } },
    resolve: { alias: Object.fromEntries([...Object.keys(mocks).map(key => [key, `mock:${key}`]), ['@limiteddissolve/kit-image-viewer', fileURLToPath(new URL('../../../packages/kit-image-viewer/src/index.ts', import.meta.url))], ['~', fileURLToPath(new URL('../src', import.meta.url))]]) },
    plugins: [vue(), AutoImport({ imports: ['vue', 'pinia', 'vue-router'], dts: false }), {
      name: 'gallery-fixture',
      resolveId: id => id.startsWith('mock:') ? id : null,
      load: id => mocks[id.slice(5)],
    }],
    build: { write: false, rollupOptions: { input: 'gallery-fixture', output: { codeSplitting: false } } },
  })
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })

  try {
    await checkGallery(browser, output, false)
    await checkRequests(browser, output)
    await checkViewer(browser, output)
    await checkLayers(browser, output, false)
    await checkLayers(browser, output, true)
    await checkScale(browser, output, 25)
    await checkScale(browser, output, 300)
    await checkMedia(browser, output)
    await checkOffline(browser, output)
    await checkLongMenu(browser, output)
    await checkGallery(browser, output, true)
  }
  finally {
    await browser.close()
  }
}

testGallery().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
