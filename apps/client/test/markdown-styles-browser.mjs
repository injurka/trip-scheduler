import assert from 'node:assert/strict'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { chromium } from 'playwright'
import AutoImport from 'unplugin-auto-import/vite'
import { build } from 'vite'

const fixture = `
import '~/assets/scss/normalize.scss'
import { createApp, h, ref } from 'vue'
import Badges from '~/components/04.features/trip-info/trip-plan/ui/day-meta-badges.vue'
const meta = ref([
 {id:'1', title:'Фокус дня',color:'#ff9f1c',content:'- **Москва:** прибытие в 09:00 на Казанский вокзал, поезд оплачен отдельно.\\n- **Шереметьево:** терминал C, быть к 17:50–18:00. Стойки открываются за три часа до вылета.\\n- **Багаж:** получить бирку и оба посадочных талона.\\n  - вложенный пункт'},
 {id:'3', title:'Документы и маршрут',color:'#ffadad',content:'- Паспорт'},
 {id:'2', title:'Финансовые затраты на день',color:'#A3D9A5',content:'- Транспорт: \`750 ₽\`.\\n- Питание: 900 ₽ — обед в аэропорту.\\n- Входные билеты и активности: 0 ₽.\\n- Связь: 0 ₽.\\n- **Итого за день:** \`1 650 ₽\`.\\n- Проживание и перелёты учтены отдельно в [Финансах](https://example.com).'},
])
window.useConfirm = () => async () => true
window.sharedIconList = []
createApp(() => h(Badges, {meta:meta.value, 'onUpdate:meta': items => meta.value = items})).mount('#app')
`
const mocks = {
  'style-fixture': fixture,
  '~/components/04.features/trip-info/composables/use-trip-info-module': `
    import { reactive, ref } from 'vue'
    const plan = reactive({trip:{id:'trip'},days:[],getSelectedDay:ref(null),
      async loadMarkdownSources(){return [{id:'other',title:'Другая поездка',markdownLibrary:{version:1,styles:[],rules:[]}}]},
      async saveMarkdownLibrary(library){ this.trip.markdownLibrary = library; return true }})
    export const useModuleStore = () => ({plan,sections:{sections:[]}})`,
  '~/components/04.features/trip-info/trip-sections/booking-section': 'export const DayBookingsModal = {}',
  '~/components/01.kit/kit-inline-md-editor': 'export const KitInlineMdEditorWrapper = {}',
  '~/components/01.kit/kit-inline-md-editor/lib/mermaid-renderer': 'export const addFullscreenButton = null, renderMermaidDiagram = null',
  '~/shared/lib/offline-cache': 'export const getOfflineImageUrl = () => null',
  '~/shared/lib/connectivity': 'export const isAppOnline = () => true',
  '~/shared/lib/lazy-component': 'export {defineAsyncComponent as lazyComponent} from "vue"',
}
async function testStyles() {
  const renderer = fileURLToPath(new URL('../src/renderer', import.meta.url))
  const { output } = await build({
    configFile: false,
    logLevel: 'error',
    css: { preprocessorOptions: { scss: { additionalData: '@use "~/assets/scss/_setup.scss" as *;' } } },
    resolve: { alias: Object.fromEntries([...Object.keys(mocks).map(key => [key, `mock:${key}`]), ['~', renderer]]) },
    plugins: [vue(), AutoImport({ imports: ['vue', 'pinia'], dts: false }), {
      name: 'style-fixture',
      resolveId: id => id.startsWith('mock:') ? id : null,
      load: id => mocks[id.slice(5)],
    }],
    build: { write: false, rollupOptions: { input: 'style-fixture', output: { codeSplitting: false } } },
  })
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })

  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(4000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<div id="app"></div>' }))
    await page.goto('https://localhost/')
    await page.addStyleTag({ content: `*{box-sizing:border-box} :root{--safe-area-inset-top:0px;--fg-primary-color:#231e23;--bg-primary-color:white;--bg-secondary-color:#f6f4f3;--font-base:sans-serif;--font-accent:sans-serif;--r-s:6px;--r-m:12px;--fg-secondary-color:#655d61;--fg-accent-color:#e45930;--bg-tertiary-color:#efece8;--border-primary-color:#ddd; font-family:sans-serif;--border-secondary-color:#ddd}${output.find(f => f.fileName.endsWith('.css')).source}` })
    await page.addScriptTag({ type: 'module', content: output.find(f => f.type === 'chunk' && f.isEntry).code })
    const click = text => page.getByText(text, { exact: true }).last().click()
    const dialog = page.locator('[role=dialog]').last()
    const screenshot = async (name) => {
      if (process.env.PREVIEW_DIR)
        await dialog.screenshot({ path: `${process.env.PREVIEW_DIR}/${name}.png`, animations: 'disabled' })
    }
    await click('Фокус дня')
    await dialog.locator('.layout-outline .md-pair').first().waitFor()
    await screenshot('focus')
    assert.equal(await dialog.locator('.md-time').count(), 2)
    assert.equal(await dialog.locator('li').first().evaluate(el => getComputedStyle(el).paddingTop), '11px')
    assert.equal(await dialog.locator('li li').evaluate(el => getComputedStyle(el).padding), '0px')
    assert.equal(await dialog.locator('li').nth(1).evaluate(el => getComputedStyle(el).marginTop), '0px')
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await click('Финансовые затраты на день')
    await dialog.locator('.md-total').waitFor()
    await screenshot('finance')
    await dialog.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished)))
    const edges = await dialog.locator('.md-amount').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().right))
    assert.equal(edges[0], edges[1])
    assert.equal(await dialog.locator('.md-amount').count(), 5)
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await click('Документы и маршрут')
    await dialog.locator('.layout-numbered').waitFor()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await page.setViewportSize({ width: 390, height: 844 })

    for (const [title, name] of [['Фокус дня', 'focus-mobile'], ['Финансовые затраты на день', 'finance-mobile']]) {
      await click(title)
      await dialog.locator('.md-pair').first().waitFor()
      const insets = await dialog.locator('.styled').evaluate((el) => {
        const outer = el.getBoundingClientRect()
        const row = el.querySelector('.md-pair').getBoundingClientRect()

        return [row.left - outer.left, outer.right - row.right]
      })
      assert.deepEqual(insets, [0, 0], title)
      await screenshot(name)
      assert.equal(await dialog.locator('.styled').evaluate(el => el.scrollWidth <= el.clientWidth + 1), true)
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
    }

    await click('Добавить инфо')
    await click('Список')
    await page.locator('.editor-form input').first().fill('Тест')
    await click('Стили и правила')
    await click('Копирование')
    await click('Найти стили в моих поездках')
    await dialog.locator('option[value="other"]').waitFor({ state: 'attached' })
    await click('Правила')
    await dialog.locator('.rule').first().waitFor()
    await click('Стили')
    await click('Дублировать')
    await page.locator('.settings input').first().fill('Мой список')
    await page.locator('.settings select').first().selectOption('cards')
    await dialog.locator('.sample .layout-cards').waitFor()
    assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true)
    await screenshot('editor')
    await click('Сохранить и выбрать')
    await click('Предпросмотр')
    await page.locator('.inline-preview .layout-cards').waitFor()
    await click('Сохранить')
    await dialog.waitFor({ state: 'hidden' })
    await click('Тест')
    await dialog.locator('.layout-cards').waitFor()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    await click('Добавить инфо')
    await click('Стили и правила поездки')
    await dialog.getByLabel('Стиль', { exact: true }).selectOption({ label: 'Мой список' })
    await click('Удалить')
    await click('Сохранить для поездки')
    await dialog.waitFor({ state: 'hidden' })
    await click('Тест')
    await dialog.locator('.kit-markdown-viewer__content').waitFor()
    assert.equal(await dialog.locator('.styled').count(), 0)
    assert.deepEqual(errors, [])
  }
  finally {
    await browser.close()
  }
}

testStyles().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
