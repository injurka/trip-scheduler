// CHROME_PATH=/usr/bin/chromium node test/review-cover-browser.mjs
import assert from 'node:assert/strict'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build } from 'vite'

async function testReviewCover() {
  const entry = fileURLToPath(new URL('../src/components/04.features/account/destination-review/lib/prepare-review-cover.ts', import.meta.url))
  const [{ output }] = await build({
    configFile: false,
    logLevel: 'error',
    build: { write: false, lib: { entry, name: 'covers', formats: ['iife'] } },
  })
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })

  try {
    const page = await browser.newPage()
    await page.addScriptTag({ content: output[0].code })
    const results = await page.evaluate(async () => {
      async function compress(width, height, noisy = false) {
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const context = canvas.getContext('2d', { alpha: !noisy })

        if (noisy) {
          // Noise exercises the byte limit as well as the dimension cap.
          const pixels = context.createImageData(width, height)

          for (let offset = 0; offset < pixels.data.length; offset += 65536)
            crypto.getRandomValues(pixels.data.subarray(offset, offset + 65536))

          context.putImageData(pixels, 0, 0)
        }

        const blob = await new Promise(resolve => canvas.toBlob(resolve, noisy ? 'image/jpeg' : 'image/png', 0.96))
        const original = new File([blob], noisy ? 'source.jpg' : 'source.png', { type: blob.type })
        const file = await window.covers.prepareReviewCover(original)
        const decoded = await createImageBitmap(file)
        const result = {
          original: original.size,
          bytes: file.size,
          type: file.type,
          name: file.name,
          width: decoded.width,
          height: decoded.height,
        }
        decoded.close()

        return result
      }

      return [await compress(4000, 3000, true), await compress(1200, 2400), await compress(90, 60)]
    })
    const [large, portrait, small] = results

    for (const file of results) {
      assert(file.bytes > 0 && file.bytes <= 400 * 1024)
      assert.equal(file.type, 'image/jpeg')
      assert.match(file.name, /\.jpg$/)
    }

    assert(large.original > 9 * 1024 * 1024)
    assert(large.width <= 1280 && Math.abs(large.width * 0.75 - large.height) <= 1)
    assert.deepEqual([portrait.width, portrait.height], [640, 1280])
    assert.deepEqual([small.width, small.height], [90, 60])

    await assert.rejects(page.evaluate(async () => {
      await window.covers.prepareReviewCover(new File(['broken'], 'broken.jpg', { type: 'image/jpeg' }))
    }), /Не удалось открыть фото/)

    for (const size of [0, 400 * 1024 + 1]) {
      await assert.rejects(page.evaluate(async (size) => {
        const image = await new Promise(resolve => document.createElement('canvas').toBlob(resolve))
        const originalEncoder = HTMLCanvasElement.prototype.toBlob
        const encoded = size ? new Blob([new Uint8Array(size)], { type: 'image/jpeg' }) : null

        try {
          HTMLCanvasElement.prototype.toBlob = callback => callback(encoded)
          await window.covers.prepareReviewCover(new File([image], 'source.png', { type: image.type }))
        }
        finally {
          HTMLCanvasElement.prototype.toBlob = originalEncoder
        }
      }, size), /Не удалось сжать фото/)
    }
  }
  finally {
    await browser.close()
  }
}

testReviewCover().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
