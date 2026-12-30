import type { ImportStep } from '@injurka/obsidian-importer-core/lib/import-plan'
import type { ImportPlan } from '@injurka/obsidian-importer-core/types/index'
import type { ValidationIssue } from '@injurka/obsidian-importer-core/validator/types'
import type { Snapshot } from './obsidian-recovery'
import { cache, mount } from '@injurka/obsidian-importer-core/browser'
import { ApiClient } from '@injurka/obsidian-importer-core/lib/api-client'
import { setRemoteLookup } from '@injurka/obsidian-importer-core/lib/geocode'
import { applyImportPlan, buildImportPlan, collectPlanImagePaths } from '@injurka/obsidian-importer-core/lib/import-plan'
import { createMetroActivityResolver } from '@injurka/obsidian-importer-core/lib/metro-resolver'
import { resolveValidationScopeContext } from '@injurka/obsidian-importer-core/validator/path-resolver'
import { validateObsidianVault } from '@injurka/obsidian-importer-core/validator/validator'
import { openDB } from 'idb'
import { clearRecovery, locked, recoveryDB, recoveryKey } from './obsidian-recovery'

export interface Preview {
  plan: ImportPlan
  issues: ValidationIssue[]
  imagePaths: string[]
}
interface Options {
  entries: { path: string, file: File }[]
  startDate?: string
  useLlm: boolean
  geocode: boolean
  remember: boolean
  userId: string
  url: string
  token: string
  telemetry: Record<string, string>
}

let preview: Preview | undefined
let token = ''
let telemetry: Record<string, string> = {}
let key = ''
let source: Options['entries'] = []
let interrupted = false
let api: ApiClient

class UploadClient extends ApiClient {
  override async createTrip(payload: Parameters<ApiClient['createTrip']>[0]) {
    const trip = await super.createTrip(payload)
    globalThis.postMessage({ pendingTrip: trip.id })
    await (await recoveryDB()).put('trips', { id: trip.id, title: payload.title }, key)

    return trip
  }

  override async uploadImage(...args: Parameters<ApiClient['uploadImage']>) {
    const db = await recoveryDB()
    const cacheKey = [key, args[0], args[1], args[2] ?? 'route']
    const saved = await db.get('uploads', cacheKey)

    if (saved)
      return saved as string

    const url = await super.uploadImage(...args)

    if (url)
      await db.put('uploads', url, cacheKey)

    return url
  }
}

function connect(options: Pick<Options, 'userId' | 'url' | 'token' | 'telemetry'>) {
  key = recoveryKey(options.url, options.userId)
  token = options.token
  telemetry = options.telemetry
  api = new UploadClient(options.url, { fetch: importFetch })

  if (!options.url)
    api.restPrefix = '/api/rest'
}
let cancellation: AbortController | undefined
const pending = new Set<Promise<Response>>()

// Let writes already accepted by the server finish before deleting the new trip.
// In particular, we need the response to POST /trips to know which trip to remove.
async function importFetch(url: string, init: RequestInit) {
  if (init.method === 'DELETE') {
    await Promise.allSettled([...pending])

    return authorizedFetch(url, init)
  }

  cancellation?.signal.throwIfAborted()
  const request = authorizedFetch(url, init)
  pending.add(request)

  try {
    const response = await request

    if (response.status >= 500)
      throw new Error('Сервер временно недоступен')

    return response
  }
  catch (error) {
    if (cancellation && !cancellation.signal.aborted) {
      interrupted = true
      cancellation.abort()
    }

    throw error
  }
  finally {
    pending.delete(request)
  }
}

let refresh: Promise<string> | undefined
let finishRefresh: ((value: string) => void) | undefined

async function authorizedFetch(url: string, init: RequestInit) {
  const headers = new Headers(init.headers)

  for (const [name, value] of Object.entries(telemetry))
    headers.set(name, value)

  const previous = token
  headers.set('Authorization', `Bearer ${token}`)
  const response = await fetch(url, { ...init, headers })

  if (response.status !== 401)
    return response

  if (token === previous) {
    refresh ??= new Promise<string>((resolve) => {
      finishRefresh = resolve
      globalThis.postMessage({ refresh: true })
    })
    token = await refresh
    refresh = undefined
  }

  if (!token)
    throw new Error('Войдите в аккаунт заново')

  headers.set('Authorization', `Bearer ${token}`)

  return fetch(url, { ...init, headers })
}

let draftKey = ''
let signature = ''
function storage() {
  return openDB('obsidian-import', 1, { upgrade: db => db.createObjectStore('drafts') })
}
export interface ImportProgress {
  stage: ImportStep | 'folder' | 'route' | 'review'
  done?: number
  detail?: string
  total?: number
}

function progress(
  stage: ImportProgress['stage'],
  done?: number,
  detail?: string,
  total?: number,
) {
  globalThis.postMessage({ progress: { stage, done, detail, total } })
}

async function restore(options: Options, root: string) {
  const {
    entries,
    startDate,
    useLlm,
    geocode,
    userId,
  } = options
  draftKey = `${userId}:${root}`

  if (!options.remember)
    return false

  const manifest = entries.map(({ path, file }) => [path, file.size, file.lastModified]).sort()
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([2, manifest, startDate, useLlm, geocode])))
  signature = String(new Uint8Array(digest))

  if (options.remember) {
    const saved = await (await storage()).get('drafts', draftKey)

    if (saved?.signature === signature) {
      preview = { ...saved.preview, imagePaths: collectPlanImagePaths(saved.preview.plan) }
      globalThis.postMessage({ preview, restored: true })

      return true
    }

    for (const [key, value] of saved?.cache ?? []) cache.set(key, value)
  }

  return false
}

async function prepare(options: Options) {
  const root = mount(options.entries)
  source = options.entries
  connect(options)
  const {
    startDate,
    useLlm,
    geocode,
  } = options

  if (await restore(options, root))
    return

  progress('folder')
  const report = validateObsidianVault(resolveValidationScopeContext(root), startDate)

  if (!report.days.length)
    throw new Error('В папке нет дней маршрута. Выберите папку одного путешествия.')

  async function remote<T>(method: string, value: unknown): Promise<T> {
    const response = await authorizedFetch(`${options.url}/api/obsidian`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method, value }),
    })

    if (!response.ok)
      throw new Error(`Ошибка сервера при обработке маршрута (${response.status})`)

    return response.json()
  }
  setRemoteLookup(remote)
  const plan = await buildImportPlan(root, {
    startDate,
    useLlm,
    geocode,
    generateDay: note => remote('day', note),
    resolveMetro: geocode ? createMetroActivityResolver(api) : undefined,
    onDay: event => progress(
      'route',
      event.done,
      event.title,
      report.days.length,
    ),
  })

  if (!plan.days.length)
    throw new Error('Не удалось разобрать дни маршрута')

  progress('review')
  preview = { plan, issues: report.issues.filter(i => i.severity !== 'info'), imagePaths: collectPlanImagePaths(plan) }

  if (options.remember) {
    await (await storage()).put('drafts', { preview, signature, cache: [...cache] }, draftKey)
  }

  globalThis.postMessage({ preview })
}

async function resolveCities(plan: ImportPlan, signal: AbortSignal) {
  progress('trip', 0, 'Сопоставляем города')
  const ids = new Set<string>()

  for (const city of plan.trip.cities) {
    if (signal.aborted) {
      return
    }

    const match = await api.resolveCity(city).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error)
      throw new Error(`Не удалось сопоставить город «${city}». ${reason}`)
    })

    if (match.status === 'resolved' && match.place)
      ids.add(match.place.id)
  }

  if (ids.size)
    plan.trip.cityIds = [...ids]
}

async function snapshot(plan: ImportPlan) {
  const paths = new Set(plan.options.uploadImages ? collectPlanImagePaths(plan) : [])

  if (plan.modules.documents) {
    for (const doc of plan.documents) paths.add(doc.filePath)
  }

  const files: Snapshot['files'] = []

  for (const { path, file } of source) {
    cancellation?.signal.throwIfAborted()

    if (!paths.has(`/vault/${path}`))
      continue

    // Detach from the original directory so a browser restart does not invalidate the file.
    const copy = new File([await file.arrayBuffer()], file.name, { type: file.type, lastModified: file.lastModified })
    files.push({ path, file: copy })
  }

  await (await recoveryDB()).put('snapshots', { plan, draftKey, files }, key)
}

interface ApplyOptions {
  token: string
  telemetry: Record<string, string>
  title: string
  shareSlug?: string
  documents: boolean
  notes: boolean
  images: boolean
  resume?: string
}

async function prepareUpload(signal: AbortSignal, data: ApplyOptions): Promise<ImportPlan> {
  const db = await recoveryDB()
  const pendingTrip = await db.get('trips', key)

  if (data.resume) {
    if (pendingTrip?.id !== data.resume)
      throw new Error('Эта загрузка уже завершена или удалена.')

    const saved: Snapshot = await db.get('snapshots', key)

    if (saved.files.length)
      mount(saved.files)

    draftKey = saved.draftKey
    const plan = saved.plan
    preview = { plan, imagePaths: collectPlanImagePaths(plan), issues: [] }
    globalThis.postMessage({ resuming: preview })

    return plan
  }

  if (pendingTrip)
    throw new Error('Сначала завершите или удалите предыдущий импорт.')

  if (!preview)
    throw new Error('Сначала подготовьте план')

  const plan = structuredClone(preview.plan)
  plan.trip.title = data.title
  plan.trip.shareSlug = data.shareSlug || undefined
  plan.modules.documents = data.documents
  plan.modules.notes = data.notes
  plan.options.uploadImages = data.images
  await resolveCities(plan, signal)
  progress('trip', 0, 'Сохраняем файлы для продолжения импорта')
  await snapshot(plan)

  return plan
}

async function apply(signal: AbortSignal, data: ApplyOptions) {
  token = data.token
  telemetry = data.telemetry
  interrupted = false
  let plan: ImportPlan

  try {
    plan = await prepareUpload(signal, data)
  }
  catch (error) {
    if (signal.aborted && !interrupted) {
      globalThis.postMessage({ cancelled: true })

      return
    }

    throw error
  }

  await transfer(plan, signal, data.resume)
}

async function finishCancellation(resume: string | undefined, rolledBack: boolean, tripId: string) {
  if (resume) {
    await api.deleteTrip(resume)
    globalThis.postMessage({ removedTrip: resume })
  }

  if (resume || rolledBack || !tripId)
    await clearRecovery(key)

  globalThis.postMessage({ cancelled: true })
}

async function transfer(plan: ImportPlan, signal: AbortSignal, resume?: string) {
  let processed = 0
  let rolledBack = false
  const result = await applyImportPlan(plan, {
    transport: api,
    signal,
    targetTripId: resume,
    resume: !!resume,
    keepPartial: () => interrupted,
    onRolledBack: (id) => {
      rolledBack = true
      globalThis.postMessage({ removedTrip: id })
    },
    onStep: progress,
    onActivity: ({ activity, day }) => progress('activities', ++processed, `День ${day.dayNumber} · ${activity.title}`),
  })

  if (interrupted) {
    await Promise.allSettled([...pending])
    throw new Error('Связь прервалась. После восстановления сети продолжите импорт.')
  }

  if (signal.aborted && result.errors.length) {
    await finishCancellation(resume, rolledBack, result.tripId)

    return
  }

  if (result.errors.length || !result.tripId) {
    if (!resume && (!result.tripId || rolledBack))
      await clearRecovery(key)

    throw new Error(result.errors.join('\n') || 'Не удалось создать путешествие')
  }

  await clearRecovery(key)

  await storage().then(db => db.delete('drafts', draftKey)).catch(() => {})
  globalThis.postMessage({ created: result.tripId })
}

globalThis.onmessage = async ({ data }) => {
  try {
    if (data.refreshed !== undefined) {
      finishRefresh?.(data.refreshed)

      return
    }

    if (data.cancel) {
      cancellation?.abort()

      return
    }

    if (data.entries) {
      await prepare(data)

      return
    }

    if (data.resume)
      connect(data)

    cancellation = new AbortController()

    try {
      const signal = cancellation.signal
      await locked(key, () => apply(signal, data))
    }
    finally {
      cancellation = undefined
    }
  }
  catch (error) {
    globalThis.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
}
