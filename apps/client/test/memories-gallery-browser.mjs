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
    import Gallery from '~/components/04.features/trip-info/trip-sections/memories-section/ui/memories-section.vue'
    window.useRoute = window.useRouter = () => ({})
    createApp(Gallery).mount('#app')
  `,
  '~/components/04.features/trip-info/composables/use-trip-info-module': `
    import { reactive, ref } from 'vue'
    const memories = [9, 30, 57, 4, 120, 2].flatMap((count, day) =>
      Array.from({ length: count }, (_, i) => ({
        id: day + '-' + i, timestamp: '2026-11-0' + (day + 4) + 'T12:00:00Z',
        imageId: day + '-' + i, image: { url: '/photo.png' },
      })))
    export const useModuleStore = () => ({
      plan: reactive({ days: ref([]) }),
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
  assert.equal(await groups.nth(4).locator('.photo-card').count(), 120)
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
