import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const web = 'https://trip-scheduler.limited-dissolve.ru'
const api = 'https://trip-scheduler-api.limited-dissolve.ru'
const settings = { kind: 'settings', days: 1 }
const budget = 13 * 60_000

// Only fixed messages and HTTP status codes may reach the Actions log.
class CheckError extends Error {}

function parse(label, text) {
  try {
    return JSON.parse(text)
  }
  catch {
    throw new CheckError(`${label} returned invalid JSON`)
  }
}

export async function checkDeployment({ release, email, password }, {
  request = fetch, now = Date.now, sleep = delay, log = console.log, warn = console.warn,
} = {}) {
  if (!/^v\d+\.\d+\.\d+[\w.+-]*$/.test(release))
    throw new CheckError('Expected a release tag in GITHUB_REF_NAME')
  if (Boolean(email) !== Boolean(password))
    throw new CheckError('Configure ADMIN_SMOKE_EMAIL and ADMIN_SMOKE_PASSWORD together')

  const deadline = now() + budget
  async function check(label, url, expected, body, token) {
    const remaining = deadline - now()
    if (remaining <= 0)
      throw new CheckError(`Timed out before ${label}`)
    let response, text
    try {
      response = await request(url, {
        method: body ? 'POST' : 'GET',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(Math.min(remaining, 10_000)),
        headers: {
          ...(url.startsWith(`${api}/`) && { Origin: web }),
          ...(body && { 'Content-Type': 'application/json' }),
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: JSON.stringify(body),
      })
      text = await response.text()
    }
    catch {
      throw new CheckError(`${label} request failed or redirected`)
    }
    if (response.status !== expected)
      throw new CheckError(`${label} returned HTTP ${response.status}, expected ${expected}`)
    return { text, headers: response.headers, type: response.headers.get('content-type') || '' }
  }

  async function readAdminScript(path) {
    const asset = await check('Admin JavaScript', web + path, 200)
    if (!/^(?:text|application)\/javascript(?:;|$)/i.test(asset.type) || !asset.text.trim() || asset.text.trimStart().startsWith('<'))
      throw new CheckError('Invalid admin JavaScript asset')
    if (asset.text.includes('__VITE_APP_SERVER_URL__'))
      throw new CheckError('Admin JavaScript does not point to the deployed API')
    return asset.text
  }

  async function ready() {
    const page = await check('Admin HTML', `${web}/admin/`, 200)
    if (!/^text\/html(?:;|$)/i.test(page.type) || !page.text.includes(`<meta name="trip-scheduler-release" content="${release}">`))
      throw new CheckError('Admin HTML does not yet contain the expected release')
    // Restrict the entry point to a single file under the fixed web origin.
    const entry = page.text.match(/<script\b[^>]*\stype="module"[^>]*\ssrc="(\/admin\/assets\/[\w.-]+\.js)"/)?.[1]
    if (!entry)
      throw new CheckError('Missing admin JavaScript entry point')
    const script = await readAdminScript(entry)
    // Vite can split the HTTP client out of the entry point. Follow only its
    // static sibling import, never arbitrary URLs or unrelated preloads.
    const chunk = script.match(/\bimport\s*\{[^}]*\}\s*from\s*["']\.\/(http-[\w-]+\.js)["']/)?.[1]
    const client = chunk ? await readAdminScript('/admin/assets/' + chunk) : script
    const hasApi = ['"', "'", '`'].some(quote => client.includes(quote + api + quote) || client.includes(quote + api + '/api/admin/'))
    if (!hasApi)
      throw new CheckError('Admin JavaScript does not point to the deployed API')
    const health = await check('API health', `${api}/health`, 200)
    if (health.text.trim() !== 'OK')
      throw new CheckError('Unexpected API health response')
    if (health.headers.get('X-Trip-Scheduler-Release') !== release)
      throw new CheckError('API has not yet reported the expected release')
    const anonymous = await check('Anonymous report', `${api}/api/admin/report`, 401, settings)
    if (anonymous.headers.get('Access-Control-Allow-Origin') !== web)
      throw new CheckError('Admin API did not allow the web origin via CORS')
  }

  let last
  for (;;) {
    try {
      await ready()
      break
    }
    catch (error) {
      if (!(error instanceof CheckError))
        throw error
      const remaining = deadline - now()
      if (remaining <= 0)
        throw new CheckError(`Deployment not confirmed within 13 minutes. ${last || error.message}`)
      if (last !== error.message)
        log(`Waiting for deployment. ${error.message}`)
      last = error.message
      await sleep(Math.min(15_000, remaining))
    }
  }

  // Login has a shared rate limit. Never retry either the invalid or the real submission.
  await check('Login validation', `${api}/api/admin/login`, 400, {})
  log('Confirmed web and API releases, runtime API URL, health, CORS and anonymous access checks.')
  if (!email) {
    warn('::warning::ADMIN_SMOKE_EMAIL and ADMIN_SMOKE_PASSWORD are not configured. Authenticated checks skipped.')
    return
  }
  const login = await check('Admin login', `${api}/api/admin/login`, 200, { email, password })
  const token = parse('Admin login', login.text)?.accessToken
  if (typeof token !== 'string' || !token)
    throw new CheckError('Missing admin access token')
  const report = await check('Settings', `${api}/api/admin/report`, 200, settings, token)
  const data = parse('Settings', report.text)
  if (data?.kind !== 'settings' || typeof data.enabled !== 'boolean' || !Number.isInteger(data.retentionDays) || data.retentionDays < 1)
    throw new CheckError('Unexpected settings payload')
  log('Confirmed admin login and protected settings report.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await checkDeployment({
      release: process.env.GITHUB_REF_NAME,
      email: process.env.ADMIN_SMOKE_EMAIL,
      password: process.env.ADMIN_SMOKE_PASSWORD,
    })
  }
  catch (error) {
    console.error(`::error::${error instanceof CheckError ? error.message : 'Unexpected deployment check failure'}`)
    process.exitCode = 1
  }
}
