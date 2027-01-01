// Run after bun run build:client:tauri. Exercise the bundled SPA with a simulated Android event channel.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

async function testSafeArea() {
  const assets = fileURLToPath(new URL('../dist-tauri/', import.meta.url))
  assert(existsSync(`${assets}index.html`), 'Run bun run build:client:tauri first')
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })

  try {
    const page = await browser.newPage({
      userAgent: 'Mozilla/5.0 (Linux; Android 13; Tablet; wv) AppleWebKit/537.36 Chrome/110.0.0.0 Safari/537.36',
      isMobile: true,
      hasTouch: true,
      viewport: { width: 1024, height: 768 },
      deviceScaleFactor: 2,
    })
    page.setDefaultTimeout(5000)
    page.setDefaultNavigationTimeout(30000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      const path = assets + (url.pathname.slice(1) || 'index.html')

      if (url.origin === 'https://tauri.localhost' && existsSync(path))
        return route.fulfill({ path })

      return route.abort()
    })
    await page.addInitScript(() => {
      localStorage.setItem('ts_onboarding_completed', 'true')
      localStorage.setItem('active-theme', 'custom')
      const callbacks = []
      window.__TAURI_INTERNALS__ = {
        transformCallback: fn => callbacks.push(fn) - 1,
        unregisterCallback: id => callbacks[id] = null,
        async invoke(command, args) {
          if (command === 'plugin:tracking|register_listener' && args.event === 'safeAreaChanged') {
            let index = 0
            window.emitInsets = message => callbacks[args.handler.id]({ index: index++, message })
            window.emitInsets({ left: 0, top: 64, right: 0, bottom: 40 })
          }

          if (command === 'get_platform_info')
            return { os: 'android' }

          return null
        },
      }
    })
    const css = (selector, property) => page.locator(selector).first().evaluate((el, key) => getComputedStyle(el)[key], property)
    const send = area => page.evaluate(insets => window.emitInsets(insets), area)
    const cdp = await page.context().newCDPSession(page)
    await page.goto('https://tauri.localhost/#/')

    // The tablet and phone layouts have different design paddings, both need the status bar.
    for (const [width, padding] of [[1024, 48], [721, 48], [720, 56], [390, 56]]) {
      await page.setViewportSize({ width, height: 768 })
      assert.equal(await css('.welcome-page', 'paddingTop'), `${padding}px`, `Welcome at ${width}px`)
      assert.equal(await css('.welcome-page', 'paddingBottom'), '36px')
      assert.equal(await css('.empty-layout', 'paddingBottom'), '0px')
    }

    await page.setViewportSize({ width: 1024, height: 768 })
    await page.evaluate(() => location.hash = '#/post/list')
    await page.locator('.feed-container').waitFor({ state: 'attached' })
    assert.equal(await css('.header', 'paddingTop'), '32px')
    assert.equal(await css('.main-content > .content-wrapper', 'paddingTop'), '88px')
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 32, bottom: 20 } })
    assert.equal(await css('.header', 'paddingTop'), '32px')
    await send({ left: 0, top: 0, right: 0, bottom: 0 })
    assert.equal(await css('.header', 'paddingTop'), '32px')
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: {} })
    assert.equal(await css('.header', 'paddingTop'), '0px')

    await send({ left: 80, top: 48, right: 12, bottom: 32 })
    assert.equal(await css('.main-content', 'paddingLeft'), '40px')
    assert.equal(await css('.main-content', 'paddingRight'), '6px')
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'custom')
    const trackingSpacing = () => page.evaluate(() => {
      const styles = getComputedStyle(document.documentElement)

      return ['--p-m', '--p-s'].map(name => styles.getPropertyValue(name).trim())
    })
    const customSpacing = await trackingSpacing()
    assert.ok(customSpacing.every(value => Number.parseFloat(value) > 0), 'Missing layout spacing in custom theme')
    await page.getByRole('button', { name: 'Настроить тему' }).click()
    await page.locator('.theme-preview--dark').click()
    await page.locator('html[data-theme=dark]').waitFor()
    assert.deepEqual(await trackingSpacing(), customSpacing)
    assert.equal(await css('.header', 'paddingTop'), '24px')
    assert.equal(await css('.main-content > .content-wrapper', 'paddingBottom'), '84px')
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--bg-primary-color')), '')

    // adjustResize shrinks the viewport with a field focused. Keep the top and
    // restore the latest navigation bar value when the keyboard closes.
    await page.getByPlaceholder('Город, место или тег...').focus()
    await page.setViewportSize({ width: 1024, height: 420 })
    await page.locator('html.is-keyboard-open').waitFor()
    await send({ left: 0, top: 48, right: 0, bottom: 56 })
    assert.equal(await css('.header', 'paddingTop'), '24px')
    assert.equal(await css('.main-content > .content-wrapper', 'paddingBottom'), '68px')
    await page.setViewportSize({ width: 1024, height: 768 })
    await page.locator('html.is-keyboard-open').waitFor({ state: 'detached' })
    assert.equal(await css('.main-content > .content-wrapper', 'paddingBottom'), '96px')

    await page.reload()
    await page.locator('.feed-container').waitFor({ state: 'attached' })
    assert.equal(await css('.header', 'paddingTop'), '32px')
    assert.deepEqual(errors, [])
  }
  finally {
    await browser.close()
  }
}

testSafeArea().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
