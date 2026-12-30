import type { ImportTripSection, Transport } from '../lib/transport'
import type { ActivityPayload, ActivitySection } from '../types'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { expect, test } from 'bun:test'
import { parseCliArgs } from '../cli/args'
import { applyImportPlan, buildImportPlan, collectPlanImagePaths, getDefaultPlanPath, loadImportPlan, saveImportPlan } from '../lib/import-plan'

function createVaultFixture(withGallery: boolean): { directory: string, imagePath: string } {
  const directory = mkdtempSync(join(tmpdir(), 'import-plan-'))
  mkdirSync(join(directory, '_', 'all'), { recursive: true })
  mkdirSync(join(directory, '02 - Маршрутный план'), { recursive: true })
  writeFileSync(join(directory, '_', 'all', 'cover.jpg'), 'cover')
  const imagePath = join(directory, 'park.jpg')
  writeFileSync(imagePath, 'image')
  writeFileSync(join(directory, 'Trip.md'), '---\ncover: "_/all/cover.jpg"\n---\n# Trip\n\n## Краткое описание\n\nPlan test trip.')
  const gallery = withGallery
    ? '\n```gallery\ntitle: Фото прогулки\nimages:\n  - park.jpg\n```\n'
    : ''
  writeFileSync(
    join(directory, '02 - Маршрутный план', '01 Walk.md'),
    `# День 01\n\n* **09:00 - 10:00** — Прогулка по парку:\n    * Идём по тропе.\n    * _Ссылка на локацию_: [Google Maps: Park](https://www.google.com/maps/search/?api=1&query=25.0,121.0)\n${gallery}`,
  )
  return { directory, imagePath }
}

test('статус и видимость берутся из корневой заметки, явные параметры имеют приоритет', async () => {
  const { directory } = createVaultFixture(false)
  const previousCacheDir = process.env.OBSIDIAN_IMPORTER_CACHE_DIR
  process.env.OBSIDIAN_IMPORTER_CACHE_DIR = join(directory, '.cache')
  try {
    const options = { useLlm: false, geocode: false, uploadImages: false }
    const note = join(directory, 'Trip.md')
    const defaults = { status: 'draft', visibility: 'private' }
    expect((await buildImportPlan(directory, options)).trip).toMatchObject(defaults)

    writeFileSync(note, '---\nstatus: unknown\nvisibility: yes\n---\n# Trip')
    expect((await buildImportPlan(directory, options)).trip).toMatchObject(defaults)

    writeFileSync(note, '---\nstatus: "completed"\nvisibility: public\n---\n# Trip')
    const plan = await buildImportPlan(directory, options)
    expect(plan.trip).toMatchObject({ status: 'completed', visibility: 'public' })
    const overrides = parseCliArgs(['--status', 'draft', '--visibility', 'private'])
    expect((await buildImportPlan(directory, { ...overrides, ...options })).trip).toMatchObject(defaults)
  }
  finally {
    if (previousCacheDir === undefined)
      delete process.env.OBSIDIAN_IMPORTER_CACHE_DIR
    else
      process.env.OBSIDIAN_IMPORTER_CACHE_DIR = previousCacheDir
    rmSync(directory, { recursive: true, force: true })
  }
})

test('buildImportPlan собирает план без записи, applyImportPlan загружает его с медиа', async () => {
  const previousCacheDir = process.env.OBSIDIAN_IMPORTER_CACHE_DIR
  const { directory, imagePath } = createVaultFixture(true)
  process.env.OBSIDIAN_IMPORTER_CACHE_DIR = join(directory, '.cache')
  try {
    const logs: string[] = []
    const plan = await buildImportPlan(directory, {
      useLlm: false,
      geocode: false,
      uploadImages: true,
      cityIds: ['city-1'],
      onLog: message => logs.push(message),
    })

    expect(plan.version).toBe(1)
    expect(plan.days).toHaveLength(1)
    const [activity] = plan.days[0]!.activities
    expect(activity?.title).toContain('Прогулка по парку')
    expect(plan.stats.activities).toBe(1)
    expect(plan.stats.galleryImages).toBe(1)
    expect(plan.stats.locations).toBe(1)

    const gallery = activity!.sections?.find((section): section is Extract<ActivitySection, { type: 'gallery' }> => section.type === 'gallery')
    expect(gallery?.localImagePaths).toEqual([imagePath])
    expect(gallery?.imageUrls).toEqual([])
    expect(JSON.stringify(plan)).not.toContain('http://localhost')
    expect(logs.join('\n')).toContain('День 1')

    // План сериализуется в файл и читается обратно без потерь
    const planPath = join(directory, '.cache', 'plans', 'trip.plan.json')
    saveImportPlan(planPath, plan)
    const restored = loadImportPlan(planPath)
    expect(restored.days[0]!.activities[0]!.sections?.length).toBe(activity!.sections?.length)

    const notePath = join(directory, 'note.jpg')
    writeFileSync(notePath, 'photo')
    const content = 'Before\n\n```gallery\ntitle: Park\nimages: ["note.jpg", "park.jpg"]\n```\n\nAfter'
    plan.notes.rootNotes.push({ title: 'Root', content })
    plan.notes.folders.push({ folderName: 'Guide', files: [{ title: 'Visit', content }] })
    expect(collectPlanImagePaths(plan).filter(path => path === notePath)).toEqual([notePath])
    const canvases: string[] = []
    const notes: string[] = []
    const uploads: string[] = []
    const activities: Array<ActivityPayload & { dayId: string }> = []
    const sections: ImportTripSection[] = []
    const captured: { tripPayload: Record<string, unknown> | null, tripUpdate: Record<string, unknown> | null } = {
      tripPayload: null,
      tripUpdate: null,
    }
    const transport = {
      createTrip: async (payload: { title: string }) => {
        captured.tripPayload = payload as unknown as Record<string, unknown>
        return { id: 'trip-1', title: payload.title }
      },
      updateTrip: async (_id: string, details: Record<string, unknown>) => {
        captured.tripUpdate = details
      },
      getTripDetails: async () => ({ sections: [] }),
      getDaysByTripId: async () => [],
      createDay: async () => ({ id: 'day-1', title: 'Day' }),
      updateDay: async (_id: string, data: { note?: string }) => {
        if (data.note)
          canvases.push(data.note)
      },
      deleteDay: async () => {},
      createActivity: async (payload: ActivityPayload & { dayId: string }) => {
        activities.push(payload)
      },
      createTripSection: async (payload: ImportTripSection) => {
        sections.push(payload)
      },
      updateTripSection: async () => {},
      createNote: async (payload: { title: string }) => ({ id: `note-${payload.title}`, title: payload.title }),
      updateNote: async (_id: string, data: { content: string }) => { notes.push(data.content) },
      uploadImage: async (_tripId: string, filePath: string, placement?: string) => {
        uploads.push(`${placement}:${basename(filePath)}`)
        return `https://cdn.test/${basename(filePath)}`
      },
      getNotesByTripId: async () => [],
      listDocuments: async () => [],
      getTripById: async () => null,
      updateActivity: async () => {},
      deleteActivity: async () => {},
    } as unknown as Transport

    const result = await applyImportPlan(plan, { transport })

    expect(result.errors).toEqual([])
    expect(result.tripId).toBe('trip-1')
    expect(result.tripCreated).toBeTrue()
    expect(captured.tripPayload?.title).toBe(plan.trip.title)
    expect(captured.tripUpdate?.cityIds).toEqual(['city-1'])
    // Обложка и фото галереи уходят на сервер на этапе применения плана
    expect(uploads).toContain('route:cover.jpg')
    expect(uploads).toContain('route:park.jpg')
    expect(uploads.filter(name => name.endsWith(':note.jpg'))).toHaveLength(1)
    const rendered = 'Before\n\n**Park**\n\n![Park](https://cdn.test/note.jpg)\n\n![Park](https://cdn.test/park.jpg)\n\nAfter'
    expect(canvases).toHaveLength(1)
    expect(canvases[0]).toContain('![Фото прогулки](https://cdn.test/park.jpg)')
    expect(canvases[0]).not.toContain('```gallery')
    expect(notes.filter(value => value === rendered)).toHaveLength(2)
    expect(sections.length).toBe(6)
    expect(activities).toHaveLength(1)
    const uploadedGallery = activities[0]!.sections?.find((section): section is Extract<ActivitySection, { type: 'gallery' }> => section.type === 'gallery')
    expect(uploadedGallery?.imageUrls).toEqual(['https://cdn.test/park.jpg'])
    expect(uploadedGallery?.localImagePaths).toBeUndefined()
    expect(result.imagesInActivities).toBe(1)
    expect(result.locationsOnMap).toBe(1)
  }
  finally {
    if (previousCacheDir === undefined)
      delete process.env.OBSIDIAN_IMPORTER_CACHE_DIR
    else
      process.env.OBSIDIAN_IMPORTER_CACHE_DIR = previousCacheDir
    rmSync(directory, { recursive: true, force: true })
  }
})

test('CLI: --prepare сохраняет план без записи, --apply загружает его без LLM и геокода', async () => {
  const { directory } = createVaultFixture(false)
  const planPath = join(directory, 'prepared.plan.json')
  writeFileSync(join(directory, 'Trip.md'), '---\nstatus: planned\nvisibility: public\n---\n# Trip')
  const requests: string[] = []
  const activities: Array<ActivityPayload & { dayId: string }> = []
  const tripUpdates: Array<{ details: Record<string, unknown> }> = []
  const tripId = '00000000-0000-4000-8000-000000000001'
  let sequence = 0

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      const path = new URL(request.url).pathname
      requests.push(`${request.method} ${path}`)
      if (path === '/auth/signin')
        return Response.json({ token: { accessToken: 'test-token' }, user: {} })
      if (path === '/geo/places/resolve')
        return Response.json({ status: 'resolved', place: { id: '00000000-0000-4000-8000-000000000002', name: 'Taipei' } })
      if (request.method === 'GET') {
        if (path.includes('details'))
          return Response.json({ sections: [] })
        return Response.json([])
      }
      const body = await request.json() as Record<string, unknown>
      if (path === `/trips/${tripId}` && request.method === 'PATCH')
        tripUpdates.push({ details: body.details as Record<string, unknown> })
      if (path === '/activities')
        activities.push(body as unknown as ActivityPayload & { dayId: string })
      if (path === '/trips')
        return Response.json({ id: tripId, title: body.title })
      return Response.json({ ...body, id: `id-${++sequence}` })
    },
  })

  try {
    const baseArgs = [
      process.execPath,
      new URL('../run.ts', import.meta.url).pathname,
      '--yes',
      '--no-llm',
      '--no-geo',
      '--no-images',
      '--dir',
      directory,
      '--start-date',
      '2026-11-04',
      '--api-url',
      server.url.href,
      '--email',
      'prepare@example.test',
      '--password',
      'test-password',
    ]
    const env = { ...process.env, OBSIDIAN_IMPORTER_CACHE_DIR: join(directory, '.cache'), AI_HUBMIX_KEY: '', OPENAI_API_KEY: '' }

    const prepare = Bun.spawn([...baseArgs, '--prepare', '--plan', planPath], { cwd: directory, env, stdout: 'pipe', stderr: 'pipe' })
    const [prepareOut, prepareErr, prepareCode] = await Promise.all([
      new Response(prepare.stdout).text(),
      new Response(prepare.stderr).text(),
      prepare.exited,
    ])
    expect({ code: prepareCode, errors: prepareCode ? prepareOut + prepareErr : '' }).toEqual({ code: 0, errors: '' })
    expect(prepareOut).toContain('ПОДГОТОВЛЕННЫЙ ПЛАН ИМПОРТА')
    expect(prepareOut).toContain('ПОСУТОЧНОЕ РАСПИСАНИЕ')

    const plan = loadImportPlan(planPath)
    expect(plan.trip).toMatchObject({ status: 'planned', visibility: 'public' })
    expect(plan.days).toHaveLength(1)
    expect(plan.days[0]!.activities).toHaveLength(1)
    expect(plan.trip.cityIds).toEqual(['00000000-0000-4000-8000-000000000002'])
    expect(getDefaultPlanPath(plan.trip)).toContain('plans')

    // Подготовка не пишет в Trip Scheduler: только авторизация и сверка городов
    const writesDuringPrepare = requests.filter(request =>
      request.startsWith('POST /trips')
      || request.startsWith('PATCH /trips')
      || request.startsWith('POST /days')
      || request.startsWith('POST /activities')
      || request.startsWith('POST /notes')
      || request.startsWith('POST /trip-sections')
      || request.startsWith('POST /api/upload'),
    )
    expect(writesDuringPrepare).toEqual([])
    expect(requests).toContain('POST /geo/places/resolve')

    const requestsBeforeApply = requests.length
    const apply = Bun.spawn([...baseArgs, '--apply', '--plan', planPath], { cwd: directory, env, stdout: 'pipe', stderr: 'pipe' })
    const [applyOut, applyErr, applyCode] = await Promise.all([
      new Response(apply.stdout).text(),
      new Response(apply.stderr).text(),
      apply.exited,
    ])
    expect({ code: applyCode, errors: applyCode ? applyOut + applyErr : '' }).toEqual({ code: 0, errors: '' })
    expect(applyOut).toContain('Импорт путешествия успешно завершен')

    const applyRequests = requests.slice(requestsBeforeApply)
    expect(applyRequests).toContain('POST /trips')
    expect(applyRequests.some(request => request.startsWith('POST /activities'))).toBeTrue()
    expect(activities).toHaveLength(1)
    expect(activities[0]!.dayId).toBeTruthy()
    // Города уже в плане — повторная сверка при загрузке не нужна
    expect(applyRequests).not.toContain('POST /geo/places/resolve')
    expect(tripUpdates[0]!.details.cityIds).toEqual(['00000000-0000-4000-8000-000000000002'])
    expect(tripUpdates[0]!.details).toMatchObject({ status: 'planned', visibility: 'public' })
    expect(readFileSync(planPath, 'utf-8')).toContain('"version": 1')
  }
  finally {
    server.stop(true)
    rmSync(directory, { recursive: true, force: true })
  }
}, 20000)

test('предпросмотр и подготовка одинаково учитывают модель, содержимое и режим без запросов', async () => {
  const { previewDays } = await import('../tui/review')
  const { computeDayLlmHash, saveLlmCache } = await import('../lib/cache')
  const { parseObsidianTripFolder } = await import('../parsers/vault')
  const previous = process.env.OBSIDIAN_IMPORTER_CACHE_DIR
  const { directory } = createVaultFixture(false)
  process.env.OBSIDIAN_IMPORTER_CACHE_DIR = join(directory, '.cache')
  try {
    const tripData = parseObsidianTripFolder(directory)
    const day = tripData.days[0]
    const options = { tripData, geocode: false, cacheOnly: true, llmModel: 'test' }
    const first = await buildImportPlan(directory, options)
    expect(first.stats.llm.fallback).toBe(1)
    saveLlmCache(new Map([[computeDayLlmHash(day.rawContent, 'test'), {
      date: new Date().toISOString(),
      model: 'test',
      activities: first.days[0].activities,
    }]]))
    tripData.days.push({ ...day, dayNumber: 2, rawContent: `${day.rawContent} edit` })
    expect(previewDays(tripData.days, 'test').map(d => d.cached)).toEqual([true, false])
    expect(previewDays(tripData.days, 'other').map(d => d.cached)).toEqual([false, false])
    const progress: number[] = []
    const plan = await buildImportPlan(directory, { ...options, onDay: event => progress.push(event.done) })
    expect(progress).toEqual([0, 1, 2])
    expect(plan.stats.llm).toEqual({ fromCache: 1, generated: 0, fallback: 1 })
  }
  finally {
    if (previous === undefined)
      delete process.env.OBSIDIAN_IMPORTER_CACHE_DIR
    else process.env.OBSIDIAN_IMPORTER_CACHE_DIR = previous
    rmSync(directory, { recursive: true, force: true })
  }
})
