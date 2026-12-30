// Run after bun run build. Network requests are intercepted in an isolated browser context.
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

async function testImport() {
  const assets = new URL('../dist/assets/', import.meta.url)
  const bundle = (await readdir(assets)).find(name => /^obsidian\.worker-.*\.js$/.test(name))
  assert(bundle, 'Build the web client first')
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH })

  try {
    const page = await browser.newPage()
    const requests = []
    const tripUpdates = []
    let createdSlug
    async function tripResponse(route, path) {
      const request = route.request()

      if (path === '/trips/cancel-trip') {
        if (request.method() === 'DELETE')
          requests.push('rollback')
        else await new Promise(resolve => setTimeout(resolve, 150))

        return route.fulfill({ json: { id: 'cancel-trip' } })
      }

      const body = request.postDataJSON()

      if (body.title === 'Cancel')
        return route.fulfill({ json: { id: 'cancel-trip', title: 'Cancel' } })

      createdSlug = body.shareSlug

      return route.fulfill({ json: { id: 'trip', title: 'Trip' } })
    }
    await page.route('**/*', async (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname

      if (path === '/')
        return route.fulfill({ contentType: 'text/html', body: '<p>Test</p>' })

      if (path === '/worker.js')
        return route.fulfill({ path: fileURLToPath(new URL(bundle, assets)), contentType: 'application/javascript' })

      requests.push(path)

      if (path === '/trips' || path === '/trips/cancel-trip')
        return tripResponse(route, path)

      if (path.startsWith('/api/rest/'))
        return route.fulfill({ status: 404, json: { error: 'Not Found' } })

      if (path.endsWith('/resolve'))
        return route.fulfill({ json: { status: 'resolved', place: { id: 'city' } } })

      if (request.method() === 'GET')
        return route.fulfill({ json: path.endsWith('details') ? { sections: [] } : [] })

      return route.fulfill({ json: { id: 'trip', title: 'Trip', url: '/img' } })
    })
    let disconnected = false
    await page.route('**/days/by-trip/trip', (route) => {
      if (disconnected)
        return route.fulfill({ json: [] })

      disconnected = true

      return route.abort('internetdisconnected')
    })
    await page.route('**/trips/trip', (route) => {
      if (route.request().method() === 'PATCH')
        tripUpdates.push(route.request().postDataJSON().details)

      return route.fulfill({ json: { id: 'trip', title: 'Trip' } })
    })
    await page.goto('https://localhost/')
    const result = await page.evaluate(async () => {
      const entries = [
        ['Trip.md', '---\nstatus: planned\nvisibility: public\n---\n# Trip\n\n## Краткое описание\n\nTest.'],
        ['02 - Маршрутный план/01 Walk.md', '# День 01\n\n* **09:00 - 10:00** — Прогулка:\n    * Идём по тропе.\n\n```gallery\ntitle: Фото прогулки\nimages:\n  - park.jpg\n```\n'],
        ['park.jpg', 'image'],
        ['00 - Файлы и документы/PrivateDocument/passport.pdf', 'fixture'],
      ].map(([path, value]) => ({ path: `Trip/${path}`, file: new File([value], path.split('/').pop()) }))
      const events = []
      let worker
      let removed
      function run(data, cancel = false) {
        return new Promise((resolve, reject) => {
          if (data.entries || data.resume) {
            worker?.terminate()
            worker = new Worker('/worker.js')
          }

          worker.onerror = event => reject(new Error(event.message))
          worker.onmessage = ({ data }) => {
            if (data.error)
              reject(new Error(data.error))
            else if (data.progress)
              events.push(data.progress)
            else if (data.pendingTrip && cancel)
              worker.postMessage({ cancel: true })
            else if (data.removedTrip)
              removed = data.removedTrip
            else if (!data.pendingTrip && !data.resuming)
              resolve(data)
          }
          worker.postMessage({ telemetry: {}, ...data })
          setTimeout(() => reject(new Error('Worker timeout')), 10000)
        })
      }
      const options = {
        entries,
        remember: true,
        useLlm: false,
        geocode: false,
        userId: 'test',
        url: location.origin,
        token: 'test',
      }
      const { preview } = await run(options)
      const { restored } = await run(options)
      const interruption = await run({
        token: 'test',
        title: 'Trip',
        shareSlug: 'singapore-malaysia',
        notes: true,
        documents: true,
        images: true,
      })

        .then(() => '', error => error.message)

      if (!interruption.includes('Связь прервалась'))
        throw new Error(`Expected interrupted upload: ${interruption}`)

      const { created } = await run({ token: 'test', resume: 'trip', userId: 'test', url: location.origin })
      const completed = events.slice()
      const { cancelled } = await run({ token: 'test', title: 'Cancel', images: true }, true)

      return {
        removed,
        cancelled,
        events: completed,
        restored,
        created,
        status: preview.plan.trip.status,
        visibility: preview.plan.trip.visibility,
        docs: preview.plan.documents.length,
        activities: preview.plan.stats.activities,
      }
    })
    const { events, ...summary } = result
    assert.deepEqual([...new Set(events.map(event => event.stage))], ['folder', 'route', 'review', 'trip', 'images', 'sections', 'days', 'notes', 'documents', 'activities'])
    assert(events.some(event => event.stage === 'images' && event.done === 1 && event.detail === 'park.jpg'))
    assert(events.some(event => event.stage === 'activities' && event.done === 1))
    assert.deepEqual(summary, {
      removed: 'cancel-trip',
      cancelled: true,
      restored: true,
      created: 'trip',
      status: 'planned',
      visibility: 'public',
      docs: 1,
      activities: 1,
    })
    assert.equal(createdSlug, 'singapore-malaysia')
    assert(tripUpdates.length > 0)
    assert(tripUpdates.every(update => update.status === 'planned' && update.visibility === 'public'))
    assert.equal(requests[0], '/geo/places/resolve')

    assert.equal(requests.filter(path => path === '/api/upload').length, 2)

    assert.equal(requests.filter(path => path === '/trips').length, 2)

    for (const path of ['rollback', '/activities', '/trpc/image.listDocuments'])
      assert.equal(requests.filter(item => item === path).length, 1, path)
  }
  finally {
    await browser.close()
  }
}
void testImport()
