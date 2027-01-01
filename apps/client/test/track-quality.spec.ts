import type { QualityAnalysis } from '../src/components/04.features/day-track-player/ui/day-track-quality.vue'
import { recordingQuality } from '@limiteddissolve/track-processing'
import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import Quality from '../src/components/04.features/day-track-player/ui/day-track-quality.vue'

vi.mock('@iconify/vue', () => ({ Icon: { render: () => null } }))

function trackPoints(accuracy: number[], longitudes: number[], pending = false) {
  return accuracy.map((a, i) => ({
    sessionId: 'test-session',
    clientPointId: `point-${i}`,
    tsUtc: 1000 + i * 5000,
    accuracy: a,
    lat: 0,
    lng: longitudes[i],
    speed: 0,
    activity: 'still' as const,
    deviceActivity: 'still' as const,
    deviceActivityConfidence: 90,
    localPending: pending,
  }))
}

it('keeps issue details compact, reports measured percentages and seeks to the selected interval', async () => {
  const quality = recordingQuality(Array.from({ length: 100 }, (_, index) => ({ sessionId: 'A', samplingIntervalMs: 3000, tsUtc: 1000 + index * 60000, accuracy: 5 })))
  const wrapper = mount(Quality, { props: { quality, timeZone: 'UTC', summaryOnly: true }, global: { stubs: { KitBtn: { template: '<button><slot /></button>' } } } })
  expect(wrapper.findAll('.quality-issue')).toHaveLength(0)
  expect(wrapper.text()).toContain('100.0%')
  expect(wrapper.text()).toContain('потеря GPS не подтверждена')
  await wrapper.get('button').trigger('click')
  expect(wrapper.emitted('review')).toHaveLength(1)
  await wrapper.setProps({ summaryOnly: false })
  expect(wrapper.findAll('.quality-issue')).toHaveLength(30)
  await wrapper.get('.quality-issue-link').trigger('click')
  expect(wrapper.emitted('seek')?.[0][0]).toEqual(quality.issues[0])
  await wrapper.findAll('button').at(-1)!.trigger('click')
  expect(wrapper.findAll('.quality-issue')).toHaveLength(60)
  wrapper.unmount()
})

it('groups nearby noisy fixes, analyzes with AI and previews the specific action', async () => {
  const rawPoints = trackPoints([5, 60, 8, 50, 9], [0, 0.0008, 0, 0.0009, 0])
  const quality = recordingQuality(rawPoints)
  const analyze = vi.fn().mockResolvedValue({ action: 'collapse-drift', reason: 'Сигналы указывают на остановку.', affectedFixes: 2 })
  const preview = vi.fn().mockResolvedValue(undefined)
  const wrapper = mount(Quality, {
    props: {
      quality,
      rawPoints,
      analyze,
      preview,
      timeZone: 'UTC',
    },
    global: { stubs: { KitBtn: { template: '<button><slot /></button>' } } },
  })
  const analyzeButton = wrapper.findAll('.quality-issue button').filter(button => button.text().trim() === 'Проверить с ИИ')
  expect(analyzeButton).toHaveLength(1)
  await analyzeButton[0].trigger('click')
  await flushPromises()
  expect(analyze).toHaveBeenCalledWith(expect.objectContaining({ startedAt: 6000, endedAt: 21000, points: 2 }))
  expect(wrapper.text()).toContain('Сигналы указывают на остановку.')
  expect(preview).not.toHaveBeenCalled()
  await wrapper.findAll('button').find(button => button.text().includes('Сгладить дрейф на остановке'))!.trigger('click')
  expect(preview).toHaveBeenCalledWith(expect.objectContaining({ startedAt: 6000 }), 'collapse-drift')
  wrapper.unmount()
})

it('hides coherent low-accuracy points and stationary pauses instead of cluttering the review dialog', async () => {
  const rawPoints = trackPoints([8, 65, 8], [0, 0.00003, 0.00005])
  const quality = recordingQuality(rawPoints)
  const analyze = vi.fn()
  const wrapper = mount(Quality, {
    props: { quality, rawPoints, analyze, timeZone: 'UTC' },
    global: { stubs: { KitBtn: { template: '<button><slot /></button>' } } },
  })

  expect(wrapper.text()).toContain('Спорных участков не найдено')
  expect(wrapper.findAll('.quality-issue')).toHaveLength(0)
  expect(analyze).not.toHaveBeenCalled()
  wrapper.unmount()
})

it('runs smart AI normalization across complex sections and stages outlier exclusions and activity fixes', async () => {
  const complex = trackPoints([8, 58, 56, 54, 8], [0, 0.0006, 0.0012, 0.0015, 0.002]).map((p, i) => ({
    ...p,
    lat: i === 2 ? 0.0005 : 0,
    activity: 'unknown' as const,
    deviceActivity: null,
    deviceActivityConfidence: null,
  }))
  const pending = trackPoints([8, 60, 8], [0, 0.0014, 0.00001], true).map(p => ({ ...p, sessionId: 'pending' }))
  const rawPoints = [...pending, ...complex]
  const analyze = vi.fn().mockResolvedValue({
    action: 'exclude-manual',
    excludedTimestamps: [complex[2].tsUtc],
    suggestedActivity: 'bus',
    reason: 'Убран одиночный выброс и определён автобус по скорости.',
    affectedFixes: 1,
  })
  const previewBatch = vi.fn().mockResolvedValue(undefined)
  const wrapper = mount(Quality, {
    props: {
      quality: recordingQuality(rawPoints),
      rawPoints,
      analyze,
      previewBatch,
      timeZone: 'UTC',
    },
    global: { stubs: { KitBtn: { template: '<button><slot /></button>' } } },
  })

  const smartBtn = wrapper.findAll('button').find(button => button.text().includes('Проверить все с ИИ'))!
  expect(smartBtn).toBeDefined()
  await smartBtn.trigger('click')
  await flushPromises()

  expect(analyze).toHaveBeenCalledOnce()
  expect(analyze).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'test-session' }))
  expect(previewBatch).toHaveBeenCalledWith([
    expect.objectContaining({
      issue: expect.objectContaining({ sessionId: 'test-session' }),
      action: 'exclude-manual',
      excludedTimestamps: [complex[2].tsUtc],
      suggestedActivity: 'bus',
    }),
  ])
  expect(wrapper.text()).toContain('Дождитесь синхронизации точек с сервером')
  wrapper.unmount()
})

it('defers live tail sections on an active trip day and stops nagging once glitches are resolved', async () => {
  const now = Date.now()
  const morning = trackPoints([8, 58, 56, 54, 8], [0, 0.0006, 0.0012, 0.0015, 0.002]).map((p, i) => ({
    ...p,
    sessionId: 'morning',
    tsUtc: now - 3 * 3600_000 + i * 5000,
    lat: i === 2 ? 0.0005 : 0,
    activity: 'unknown' as const,
    deviceActivity: null,
    deviceActivityConfidence: null,
  }))
  const liveTail = trackPoints([8, 60, 8], [0.01, 0.0114, 0.01002]).map((p, i) => ({
    ...p,
    sessionId: 'live',
    tsUtc: now - 20_000 + i * 5000,
  }))
  const rawPoints = [...morning, ...liveTail]
  const analyze = vi.fn().mockResolvedValue({
    action: null,
    suggestedActivity: null,
    reason: 'Точки согласуются с маршрутом.',
    affectedFixes: 0,
  })
  const results: Record<string, QualityAnalysis> = {}
  const wrapper = mount(Quality, {
    props: {
      'quality': recordingQuality(rawPoints),
      rawPoints,
      analyze,
      'isLiveDay': true,
      results,
      'onUpdate:results': (next: Record<string, QualityAnalysis>) => wrapper.setProps({ results: next }),
      'timeZone': 'UTC',
    },
    global: { stubs: { KitBtn: { template: '<button><slot /></button>' } } },
  })

  expect(wrapper.text()).toContain('Идёт запись…')
  const smartBtn = wrapper.findAll('button').find(button => button.text().includes('Проверить все с ИИ'))!
  await smartBtn.trigger('click')
  await flushPromises()

  // Live tail issue is skipped; only the completed morning issue is sent to AI
  expect(analyze).toHaveBeenCalledOnce()
  expect(analyze).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'morning' }))
  expect(wrapper.text()).toContain('Проверка завершена')

  // Once only resolved morning sections remain (plus any pauses), summary stops nagging
  const pauseAfter = { ...morning.at(-1)!, tsUtc: morning.at(-1)!.tsUtc + 120_000, lng: 0.005, clientPointId: 'after-pause' }
  const settledPoints = [...morning, pauseAfter]
  await wrapper.setProps({ isLiveDay: false, rawPoints: settledPoints, quality: recordingQuality(settledPoints), summaryOnly: true })
  expect(wrapper.text()).toContain('Спорных участков, требующих правки, нет.')
  expect(wrapper.text()).not.toContain('Проверить участки')
  wrapper.unmount()
})

it('offers a high-accuracy vehicle between confirmed metro rides for local review', async () => {
  const rawPoints = Array.from({ length: 61 }, (_, i) => ({
    sessionId: 'metro-session',
    clientPointId: String(i),
    tsUtc: 1000 + i * 3000,
    lat: 25,
    lng: 121 + i * 24 / 100750,
    speed: 8,
    accuracy: 6,
    activity: i <= 20 || i >= 40 ? 'metro' as const : 'vehicle' as const,
    activitySource: i <= 20 || i >= 40 ? 'manual' as const : 'automatic' as const,
  }))
  const previewBatch = vi.fn()
  const wrapper = mount(Quality, {
    props: {
      rawPoints,
      quality: recordingQuality(rawPoints),
      previewBatch,
      corrections: [
        {
          id: 'first',
          sessionId: 'metro-session',
          activity: 'metro',
          createdAt: 1,
          startedAt: 1000,
          endedAt: 62100,
        },
        {
          id: 'last',
          sessionId: 'metro-session',
          activity: 'metro',
          createdAt: 2,
          startedAt: 120600,
          endedAt: 181000,
        },
      ],
    },
    global: { stubs: { KitBtn: { template: '<button><slot /></button>' } } },
  })

  try {
    expect(wrapper.text()).toContain('Метро → Авто → Метро')
    await wrapper.findAll('button').find(b => b.text().includes('Транспорт: Метро'))!.trigger('click')
    expect(previewBatch).toHaveBeenCalledWith([expect.objectContaining({
      suggestedActivity: 'metro',
      issue: expect.objectContaining({ startedAt: 61000, endedAt: 121000 }),
    })])
  }
  finally { wrapper.unmount() }
})

it('does not treat the edges of a four-minute gap as a run of unknown transport', () => {
  const rawPoints = trackPoints([8, 8], [0, 0.02]).map((p, i) => ({ ...p, tsUtc: 1000 + 240_000 * i, activity: 'unknown' as const }))
  const wrapper = mount(Quality, { props: { rawPoints, quality: recordingQuality(rawPoints), analyze: vi.fn() } })
  expect(wrapper.text()).toContain('Пауза в записи')
  expect(wrapper.text()).not.toContain('Неясен тип транспорта')
  expect(wrapper.text()).not.toContain('Проверить с ИИ')
  wrapper.unmount()
})

it('keeps insufficient evidence distinct from a clean track', async () => {
  const rawPoints = trackPoints([8, 8, 8, 8], [0, 0.00015, 0.0003, 0.00045]).map(p => ({ ...p, activity: 'unknown' as const }))
  const wrapper = mount(Quality, {
    props: { rawPoints, quality: recordingQuality(rawPoints), analyze: vi.fn().mockResolvedValue({ action: null, insufficient: true, affectedFixes: 0, reason: 'Недостаточно данных' }) },
    global: { stubs: { KitBtn: { template: '<button><slot /></button>' } } },
  })
  await wrapper.findAll('button').find(b => b.text().includes('Проверить все'))!.trigger('click')
  await flushPromises()
  expect(wrapper.text()).toContain('Мало данных')
  expect(wrapper.text()).not.toContain('В норме')
  expect(wrapper.text()).not.toContain('Правки не нужны')
  wrapper.unmount()
})

it('abandons a batch when the review is closed during a provider request', async () => {
  const first = trackPoints([8, 60, 8], [0, 0.0014, 0.00002])
  const rawPoints = [...first, ...first.map(p => ({ ...p, sessionId: 'later', tsUtc: p.tsUtc + 600000 }))]
  let resolve!: (value: QualityAnalysis) => void
  const analyze = vi.fn(() => new Promise<QualityAnalysis>((done) => {
    resolve = done
  }))
  const previewBatch = vi.fn()
  const wrapper = mount(Quality, {
    props: { quality: recordingQuality(rawPoints), rawPoints, analyze, previewBatch },
    global: { stubs: { KitBtn: { template: '<button><slot /></button>' } } },
  })
  await wrapper.findAll('button').find(btn => btn.text().includes('Проверить все с ИИ'))!.trigger('click')
  wrapper.unmount()
  resolve({ action: 'exclude-spike', reason: 'Скачок', affectedFixes: 1 })
  await flushPromises()
  expect(analyze).toHaveBeenCalledOnce()
  expect(previewBatch).not.toHaveBeenCalled()
})

it('explains a persistent position jump without offering a metro line or an AI repair', () => {
  const rawPoints = trackPoints([8, 8, 8, 8], [0, 0.00004, 0.016, 0.01604])
  const wrapper = mount(Quality, { props: { quality: recordingQuality(rawPoints), rawPoints, analyze: vi.fn() } })
  expect(wrapper.text()).toContain('Резкая смена координат')
  expect(wrapper.text()).toContain('расстояние между ними исключено')
  expect(wrapper.text()).not.toContain('Проверить с ИИ')
  wrapper.unmount()
})

it.each([false, true])('offers a retry when the metro catalog fails and never claims a complete check (summary %s)', async (summaryOnly) => {
  const retryMetro = vi.fn(async () => {})
  const wrapper = mount(Quality, {
    props: { summaryOnly, quality: recordingQuality([]), rawPoints: [], retryMetro },
    global: { stubs: { KitBtn: { template: '<button><slot /></button>' } } },
  })

  try {
    expect(wrapper.text()).not.toContain('Спорных участков не найдено')
    await wrapper.get('button').trigger('click')
    expect(retryMetro).toHaveBeenCalledOnce()
    await wrapper.setProps({ retryMetro: undefined })
    expect(wrapper.text()).toContain('Спорных участков не найдено')
  }
  finally { wrapper.unmount() }
})
