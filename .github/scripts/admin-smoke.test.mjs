import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkDeployment } from './admin-smoke.mjs'

const release = 'v2.60.52'
const account = { email: 'smoke@example.test', password: 'synthetic-password' }
const web = 'https://trip-scheduler.limited-dissolve.ru'
const api = 'https://trip-scheduler-api.limited-dissolve.ru'
const entry = '/admin/assets/index-O1d_h2.js'
const page = `<meta name="trip-scheduler-release" content="${release}"><script type="module" crossorigin src="${entry}"></script>`
const response = (value, type = 'text/plain') => new Response(value, { headers: { 'Content-Type': type } })
const health = (value = 'OK', tag = release) => new Response(value, { headers: { 'X-Trip-Scheduler-Release': tag } })
const anonymous = (origin = web) => new Response(null, { status: 401, headers: { 'Access-Control-Allow-Origin': origin } })

function fixture(overrides = {}) {
  const calls = []
  const logs = []
  const warnings = []
  let time = 0
  const routes = {
    [`${web}/admin/`]: () => response(page, 'text/html'),
    [web + entry]: () => response('var Xs=`' + api + '`;', 'text/javascript; charset=utf-8'),
    [`${api}/health`]: () => health(),
    [`${api}/api/admin/login`]: ({ body }) => body === '{}'
      ? new Response(null, { status: 400 })
      : Response.json({ accessToken: 'synthetic-token' }),
    [`${api}/api/admin/report`]: ({ headers }) => headers.Authorization
      ? Response.json({ kind: 'settings', enabled: false, retentionDays: 90 })
      : anonymous(),
    ...overrides,
  }
  const run = (credentials = {}) => checkDeployment({ release, ...credentials }, {
    now: () => time,
    sleep: async ms => { time += ms },
    request: async (url, options) => {
      calls.push({ url, ...options })
      return routes[url](options)
    },
    log: message => logs.push(message),
    warn: message => warnings.push(message),
  })
  return { calls, logs, warnings, run, elapsed: () => time }
}

test('waits for the exact release and a healthy API, then validates login once without secrets', async () => {
  let current = false
  let healthy = false
  const f = fixture({
    [`${web}/admin/`]: () => {
      const html = current ? page : page.replace(release, `${release}0`)
      current = true
      return response(html, 'text/html')
    },
    [`${api}/health`]: () => {
      const result = healthy ? 'OK' : 'starting'
      healthy = true
      return health(result)
    },
  })
  await f.run()
  assert.equal(f.elapsed(), 30_000)
  assert.deepEqual(f.calls.filter(c => c.url.endsWith('/login')).map(c => c.body), ['{}'])
  assert.equal(f.warnings.length, 1)
  assert.match(f.warnings[0], /^::warning::/)
})

test('verifies the runtime URL in the HTTP client imported by a split Vite bundle', async () => {
  const path = '/admin/assets/http-Ab_C-d.js'
  const script = 'import{n as x,r as y}from"./http-Ab_C-d.js";'
  const f = fixture({
    [web + entry]: () => response(script, 'text/javascript'),
    [web + path]: () => response('var e=`' + api + '`;', 'application/javascript'),
  })
  await f.run()
  assert.equal(f.elapsed(), 0)
  assert.deepEqual(f.calls.slice(0, 3).map(c => c.url), [web + '/admin/', web + entry, web + path])
  assert.equal(f.calls[2].redirect, 'error')
})

test('requires the imported HTTP client itself to contain the deployed URL', async () => {
  for (const client of [
    response('var e="__VITE_APP_SERVER_URL__"', 'application/javascript'),
    response('var e="' + api + '.example.test"', 'application/javascript'),
    response('<html>', 'text/html'),
  ]) {
    const f = fixture({
      [web + entry]: () => response('import {x} from "./http-1.js";var unrelated="' + api + '"', 'text/javascript'),
      [web + '/admin/assets/http-1.js']: () => client.clone(),
    })
    await assert.rejects(f.run(account), /not confirmed/)
    assert.ok(f.calls.every(c => c.url.startsWith(web + '/admin/')))
  }
})

test('does not fetch external or nested script imports during verification', async () => {
  for (const src of ['https://external.test/http-1.js', '../http-1.js', './http-dir/client.js']) {
    const f = fixture({ [web + entry]: () => response('import {x} from "' + src + '"', 'text/javascript') })
    await assert.rejects(f.run(), /deployed API/)
    assert.ok(f.calls.every(c => c.url === web + '/admin/' || c.url === web + entry))
  }
})

test('sends credentials and token only to their fixed endpoints with redirects disabled', async () => {
  const f = fixture()
  await f.run(account)
  assert.ok(f.calls.every(c => c.redirect === 'error' && c.cache === 'no-store' && c.signal instanceof AbortSignal))
  for (const call of f.calls)
    assert.equal(call.headers.Origin, call.url.startsWith(api) ? web : undefined)
  assert.deepEqual(f.calls.filter(c => c.method === 'POST').map(c => [c.url, JSON.parse(c.body), c.headers.Authorization]), [
    [`${api}/api/admin/report`, { kind: 'settings', days: 1 }, undefined],
    [`${api}/api/admin/login`, {}, undefined],
    [`${api}/api/admin/login`, account, undefined],
    [`${api}/api/admin/report`, { kind: 'settings', days: 1 }, 'Bearer synthetic-token'],
  ])
  assert.equal(f.warnings.length, 0)
  assert.doesNotMatch(f.logs.join(' '), /synthetic|example\.test/)
})

test('rejects a partial pair of secrets before any requests', async () => {
  const f = fixture()
  await assert.rejects(f.run({ email: account.email }), /together/)
  await assert.rejects(f.run({ password: account.password }), /together/)
  assert.equal(f.calls.length, 0)
})

test('stale markup, external scripts, SPA fallbacks and an unprotected API cannot confirm deployment', async () => {
  for (const overrides of [
    { [`${web}/admin/`]: () => response(page.replace(release, 'dev'), 'text/html') },
    { [`${web}/admin/`]: () => response(page.replace(entry, 'https://external.test/bad.js'), 'text/html') },
    { [web + entry]: () => response('<html>', 'text/html') },
    { [`${api}/api/admin/report`]: () => Response.json({}) },
  ]) {
    const f = fixture(overrides)
    await assert.rejects(f.run(account), /not confirmed/)
    assert.equal(f.elapsed(), 13 * 60_000)
    assert.ok(f.calls.every(c => !c.url.includes('external.test') && !c.url.endsWith('/login')))
  }
})

test('requires a replaced API URL, exact backend release and CORS on the anonymous report before login', async () => {
  for (const [overrides, reason] of [
    [{ [web + entry]: () => response(`let url="${api}.example.test"`, 'text/javascript') }, /deployed API/],
    [{ [web + entry]: () => response(`let url="${api}", next="__VITE_APP_SERVER_URL__"`, 'text/javascript') }, /deployed API/],
    [{ [`${api}/health`]: () => response('OK') }, /expected release/],
    [{ [`${api}/health`]: () => health('OK', release + '0') }, /expected release/],
    [{ [`${api}/api/admin/report`]: () => new Response(null, { status: 401 }) }, /CORS/],
    [{ [`${api}/api/admin/report`]: () => anonymous('https://other.example.test') }, /CORS/],
  ]) {
    const f = fixture(overrides)
    await assert.rejects(f.run(account), reason)
    assert.equal(f.elapsed(), 13 * 60_000)
    assert.ok(f.calls.every(c => !c.url.endsWith('/login')))
  }
})

test('login and settings failures are final and do not echo responses or transport errors', async () => {
  for (const overrides of [
    { [`${api}/api/admin/login`]: () => new Response(null, { status: 429 }) },
    { [`${api}/api/admin/login`]: ({ body }) => body === '{}' ? new Response(null, { status: 400 }) : response(account.password) },
    { [`${api}/api/admin/report`]: ({ headers }) => {
      if (headers.Authorization)
        throw new Error(headers.Authorization)
      return anonymous()
    } },
    { [`${api}/api/admin/report`]: ({ headers }) => headers.Authorization ? Response.json({}) : anonymous() },
  ]) {
    const f = fixture(overrides)
    await assert.rejects(f.run(account), error => !/synthetic|example\.test/.test(error.message))
    assert.equal(f.elapsed(), 0)
    assert.ok(f.calls.filter(c => c.url.endsWith('/login')).length <= 2)
    assert.doesNotMatch([...f.logs, ...f.warnings].join(' '), /synthetic|example\.test/)
  }
})
