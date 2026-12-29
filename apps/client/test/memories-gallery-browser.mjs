import assert from 'node:assert/strict'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { chromium } from 'playwright'
import AutoImport from 'unplugin-auto-import/vite'
import { build } from 'vite'

const mocks = {
  'gallery-fixture': `
    import { createApp } from 'vue'
    import { addCollection } from '@iconify/vue'
    import icons from '~/assets/icons-bundle.json'
    import '~/assets/scss/normalize.scss'
    import '~/assets/scss/global.scss'
    import '~/assets/scss/atomic.scss'
    import Gallery from '~/components/04.features/trip-info/trip-sections/memories-section/ui/memories-section.vue'
    addCollection(icons)
    document.documentElement.dataset.theme = 'light'
    window.useRoute = window.useRouter = () => ({})
    createApp(Gallery).mount('#app')
  `,
  '~/components/04.features/trip-info/composables/use-trip-info-module': `
    import { reactive, ref } from 'vue'
    const days = [
      '🛫 Прилёт в город и прогулка по старому кварталу',
      '🌆 Вечерняя прогулка по набережной и ужин с видом на город',
      '🏙️ Огни большого города',
      '🏮 Уличный фестиваль фонарей',
      '🏖️ Пляж и поездка на побережье',
    ].map((title, i) => ({ id: String(i), title, date: '2026-11-' + (i + 18) }))
    const memories = [9, 30, 57, 4, 122, 2].flatMap((count, day) =>
      Array.from({ length: count }, (_, i) => ({
        id: day + '-' + i, timestamp: days[day] ? days[day].date + 'T12:00:00Z' : null,
        rating: day === 4 && i >= 96 ? 4 + i % 2 : 3,
        imageId: day + '-' + i, image: { url: '/photo.png' },
      })))
    memories.push({ id: 'note', timestamp: '2026-12-01T12:00:00Z' })
    export const useModuleStore = () => ({
      plan: reactive({ days: ref(days) }),
      memories: reactive({ memories: ref(memories), isLoadingMemories: ref(false) }),
    })
  `,
  '~/shared/composables/use-store': `
    import { reactive, ref } from 'vue'
    export const useAppStore = () => ({ layout: reactive({ isHeaderVisible: ref(true) }) })
  `,
  '~/components/01.kit/kit-image-viewer': 'export const KitImageViewer = {}, useImageViewer = () => ({ isOpen: { value: false } })',
  '~/shared/lib/url': 'export const resolveApiUrl = url => url',
  '~/shared/lib/connectivity': 'export const useConnectivity = () => ({ isOnline: { value: true } })',
  '~/shared/lib/offline-cache': 'export const getOfflineImageUrl = () => null',
}

async function checkGallery(browser, output, fullscreen) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 820 } })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => route.request().resourceType() === 'image'
    ? route.fulfill({ path: fileURLToPath(new URL('../src/assets/images/smth-wrong.png', import.meta.url)) })
    : route.fulfill({ contentType: 'text/html', body: '<div id="app"></div>' }))
  await page.goto('https://localhost/')
  await page.addStyleTag({ content: output.find(file => file.fileName.endsWith('.css')).source })
  await page.addScriptTag({ type: 'module', content: output.find(file => file.isEntry).code })
  const groups = page.locator('.gallery-group')
  const toggle = index => groups.nth(index).locator('.chip-toggle-btn').click()
  await page.getByLabel('Крупная сетка', { exact: true }).click()

  if (fullscreen)
    await page.getByLabel('На весь экран', { exact: true }).click()

  assert.equal(await page.locator('.photo-card').count(), 50)

  // Batch two finishes the collapsed third day and adds just four visible photos.
  // The trigger stays in view and must advance again without a scroll.
  for (const index of [0, 1, 2])
    await toggle(index)

  await groups.nth(4).waitFor()
  assert.equal(await groups.count(), 5)

  // A whole batch fits inside a collapsed day without moving the trigger at all.
  await toggle(3)
  await toggle(4)
  await groups.nth(5).waitFor()
  await page.locator('.load-trigger').waitFor({ state: 'detached' })
  await toggle(4)
  await groups.nth(4).locator('img.image').first().waitFor()
  await page.waitForFunction(() => {
    const image = document.querySelectorAll('.gallery-group')[4].querySelector('img.image')

    return image?.naturalWidth > 0 && image.style.opacity === '1'
  })
  assert.equal(await groups.nth(4).locator('.photo-card').count(), 122)
  const trigger = page.locator('.filter-trigger')
  const options = page.getByRole('menuitemradio')
  await trigger.click()
  await options.first().waitFor()
  assert.equal(await options.count(), 7)
  assert.match(await options.first().textContent(), /224 фото/)
  assert.match(await options.last().textContent(), /Без даты/)
  await options.nth(5).click()
  await groups.nth(1).waitFor({ state: 'detached' })
  assert.equal(await page.locator('.photo-card').count(), 50)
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

async function testGallery() {
  const { output } = await build({
    configFile: false,
    logLevel: 'error',
    css: { preprocessorOptions: { scss: { additionalData: '@use "~/assets/scss/_setup.scss" as *;' } } },
    resolve: { alias: Object.fromEntries([...Object.keys(mocks).map(key => [key, `mock:${key}`]), ['~', fileURLToPath(new URL('../src', import.meta.url))]]) },
    plugins: [vue(), AutoImport({ imports: ['vue', 'pinia'], dts: false }), {
      name: 'gallery-fixture',
      resolveId: id => id.startsWith('mock:') ? id : null,
      load: id => mocks[id.slice(5)],
    }],
    build: { write: false, rollupOptions: { input: 'gallery-fixture', output: { codeSplitting: false } } },
  })
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })

  try {
    await checkGallery(browser, output, false)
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
