import assert from 'node:assert/strict'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { chromium } from 'playwright'
import { build } from 'vite'

// Exercise Reka's actual animation events without starting the application or its API.
const fixture = `
  import { createApp, h, ref } from 'vue'
  import '~/assets/scss/global.scss'
  import '~/assets/scss/normalize.scss'
  import { KitDialogMount, KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
  import Confirm from '~/components/01.kit/kit-confirm-dialog/ui/kit-confirm-dialog.vue'
  import Drawer from '~/components/01.kit/kit-drawer/ui/kit-drawer.vue'
  const mode = ref('')
  window.show = name => mode.value = name
  const dismiss = () => window.show('')
  const ratings = () => h('div', { class: 'ratings' }, Array.from({ length: 100 }, () => h('div', '5/5')))
  createApp(() => [
    h(KitDialogMount, { open: mode.value === 'dialog' }, () => h(KitDialogWithClose, {
      visible: mode.value === 'dialog', title: 'Test', fullscreenable: true, 'onUpdate:visible': dismiss,
    }, ratings)),
    h(Confirm, { open: mode.value === 'confirm', title: 'Test', description: 'Confirm', confirmText: 'OK',
      onConfirm: dismiss, onCancel: dismiss }),
    h(Drawer, { open: mode.value === 'drawer', 'onUpdate:open': dismiss }, () => 'Drawer'),
  ]).mount('#app')
`

async function testDialogs() {
  const renderer = fileURLToPath(new URL('../src/renderer', import.meta.url))
  const { output } = await build({
    configFile: false,
    logLevel: 'error',
    resolve: { alias: { '~': renderer } },
    css: { preprocessorOptions: { scss: { additionalData: '@use \'~/assets/scss/_setup.scss\' as *;' } } },
    plugins: [vue(), {
      name: 'dialog-fixture',
      resolveId: id => id === 'dialog-fixture' ? id : null,
      load: id => id === 'dialog-fixture' ? fixture : null,
    }],
    build: { write: false, rollupOptions: { input: 'dialog-fixture' } },
  })
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, ignoreDefaultArgs: ['--hide-scrollbars'] })

  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(3000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<div id="app"></div>' }))
    await page.goto('https://localhost/')
    await page.addStyleTag({ content: `:root { --safe-area-inset-top: 0px }${output.find(file => file.fileName.endsWith('.css')).source}` })
    await page.addScriptTag({ type: 'module', content: output.find(file => file.type === 'chunk').code })
    await page.waitForFunction(() => typeof window.show === 'function')
    const panel = page.locator('.dialog-content-wrapper, .drawer-content-wrapper')
    const show = async (mode) => {
      await page.evaluate(name => window.show(name), mode)
      await panel.waitFor()
      await panel.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
    }

    for (const [mode, action, animation] of [
      ['dialog', 'button', 'content-warp-out'],
      ['dialog', 'outside', 'content-warp-out'],
      ['dialog', 'fullscreen', 'overlay-hide'],
      ['confirm', 'Escape', 'content-hide'],
      ['drawer', 'Escape', 'slide-out-to-left'],
      ['dialog', 'mobile', 'content-slide-down'],
    ]) {
      if (action === 'mobile')
        await page.setViewportSize({ width: 390, height: 844 })

      await show(mode)

      if (action === 'fullscreen')
        await panel.locator('.dialog-control').first().click()

      if (mode === 'dialog') {
        const layout = await panel.evaluate((el) => {
          const body = el.querySelector('.dialog-body')
          const content = body.querySelector('.ratings').getBoundingClientRect()
          const header = el.querySelector('.dialog-header').getBoundingClientRect()
          const scrollbar = body.offsetWidth - body.clientWidth
          body.scrollTop = body.scrollHeight

          return {
            gap: body.getBoundingClientRect().right - scrollbar - content.right,
            aligned: content.left === header.left && content.right + scrollbar === header.right,
            scrolled: body.scrollTop > 0,
            horizontalOverflow: body.scrollWidth > body.clientWidth,
          }
        })
        assert(layout.gap >= 8, `${action}: no room for an overlay scrollbar`)
        assert(layout.aligned && layout.scrolled && !layout.horizontalOverflow, JSON.stringify(layout))
      }

      if (action === 'button')
        await panel.locator('.dialog-control').last().click()
      else if (action === 'outside')
        await page.mouse.click(10, 10)
      else
        await page.keyboard.press('Escape')

      await page.waitForSelector('[data-state="closed"]', { state: 'attached' })
      const { name, opacity } = await panel.evaluate((el) => {
        const exit = el.getAnimations().find(a => a instanceof CSSAnimation)
        exit.currentTime = exit.effect.getTiming().duration / 2

        return { name: exit.animationName, opacity: Number(getComputedStyle(el).opacity) }
      })
      assert(name.startsWith(animation), `${action}: ${name}`)

      if (mode !== 'drawer')
        assert(Math.abs(opacity - 0.5) < 0.05)

      await panel.waitFor({ state: 'detached' })
      await page.locator('.dialog-overlay, .drawer-overlay').waitFor({ state: 'detached' })
    }

    await show('dialog')
    await page.keyboard.press('Escape')
    await show('dialog')
    assert.equal(await panel.getAttribute('data-state'), 'open')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    assert.equal(await panel.evaluate(el => getComputedStyle(el).animationName), 'none')
    await page.evaluate(() => window.show(''))
    await panel.waitFor({ state: 'detached' })
    assert.deepEqual(errors, [])
  }
  finally {
    await browser.close()
  }
}

testDialogs().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
