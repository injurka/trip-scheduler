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
  import '~/assets/scss/atomic.scss'
  import '~/assets/scss/normalize.scss'
  import { KitDialogMount, KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
  import Sheet from '~/components/01.kit/kit-bottom-sheet/ui/kit-bottom-sheet.vue'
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
    h(Drawer, { open: mode.value.startsWith('drawer'), side: mode.value.split('-')[1], 'onUpdate:open': dismiss }, ratings),
    h(Sheet, { modelValue: mode.value === 'sheet', title: 'Test', 'onUpdate:modelValue': dismiss }, ratings),
  ]).mount('#app')
`

async function testSafeArea({ page, panel, show, close }) {
  // Asymmetric system bars on a tablet. Center within the usable rectangle.
  await page.setViewportSize({ width: 600, height: 480 })
  await page.evaluate(() => document.documentElement.classList.add('is-tauri'))
  await page.addStyleTag({
    content: `
      :root { --native-safe-area-inset-top: 48px; --native-safe-area-inset-bottom: 24px; --native-safe-area-inset-left: 64px; }
    `,
  })

  for (const mode of ['dialog', 'confirm']) {
    await show(mode)
    const { x, y, width, height } = await panel.boundingBox()
    assert.equal(y + height / 2, (48 + 480 - 24) / 2, mode)
    assert.equal(x + width / 2, (64 + 600) / 2, mode)
    assert(y >= 48 && y + height <= 480 - 24 && x >= 64 && x + width <= 600, mode)
    await close()
  }

  for (const mode of ['drawer', 'drawer-top']) {
    await show(mode)
    assert((await panel.locator('.close-button').boundingBox()).y >= 48, mode)
    const { x, y } = await panel.locator('.ratings').boundingBox()
    assert(y >= 48 && x >= 64, mode)
    await close()
  }

  // A tall sheet must fit between the system bar and the keyboard.
  await page.setViewportSize({ width: 390, height: 600 })
  await page.evaluate(() => document.documentElement.classList.add('is-keyboard-open'))
  await page.addStyleTag({
    content: `
      :root { --native-safe-area-inset-left: 0px; --visible-height: 360px; --keyboard-inset-height: 240px; }
    `,
  })

  for (const mode of ['dialog', 'drawer-bottom', 'sheet']) {
    await show(mode)
    const { y, height } = await panel.boundingBox()
    assert(y >= 48, mode)
    assert.equal(y + height, 360, mode)
    assert.equal(await panel.evaluate(el => getComputedStyle(el).paddingBottom), mode === 'dialog' ? '12px' : '0px')
    await close()
  }
}

async function testDialogs() {
  const srcDir = fileURLToPath(new URL('../src', import.meta.url))
  const { output } = await build({
    configFile: false,
    logLevel: 'error',
    resolve: { alias: { '~': srcDir } },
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
    await page.addStyleTag({ content: output.find(file => file.fileName.endsWith('.css')).source })
    await page.addScriptTag({ type: 'module', content: output.find(file => file.type === 'chunk').code })
    await page.waitForFunction(() => typeof window.show === 'function')
    const panel = page.locator('.dialog-content-wrapper, .drawer-content-wrapper, .kit-bottom-sheet')
    const show = async (mode) => {
      await page.evaluate(name => window.show(name), mode)
      await panel.waitFor()

      if (mode === 'sheet')
        await page.locator('.kit-sheet-slide-enter-active').waitFor({ state: 'detached' })

      await panel.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
    }
    const close = async () => {
      await page.evaluate(() => window.show(''))
      await panel.waitFor({ state: 'detached' })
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
    await close()

    await testSafeArea({ page, panel, show, close })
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
