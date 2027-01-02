import { describe, expect, it } from 'bun:test'

describe.skipIf(!process.env.CORRECTION_BATCH_TEST_DATABASE_URL)('AI track geometry corrections', () => {
  it('uses relative evidence, only persists on confirmation, and restores the original on undo', async () => {
    process.env.DATABASE_URL = process.env.CORRECTION_BATCH_TEST_DATABASE_URL!
    const { db, pool } = await import('../../../db')
    const { llmModels, llmTokenUsage, plans, trackPoints, users } = await import('../../../db/schema')
    const { eq } = await import('drizzle-orm')
    const { DEFAULT_AI_MODEL } = await import('~/lib/llm')
    const { analyzeTrackQuality } = await import('./track-quality-analysis')
    const { saveCorrectionBatch } = await import('./correction-batch')
    const { trackingService } = await import('./tracking.service')
    const [plan] = await db.insert(plans).values({ name: crypto.randomUUID(), monthlyLlmCredits: 1000 }).returning()
    const [owner] = await db.insert(users).values({ planId: plan.id }).returning()
    await db.insert(llmModels).values({ id: DEFAULT_AI_MODEL, costPerMillionInputTokens: 1 }).onConflictDoNothing()

    let requests = 0
    let payload = ''
    let decision = '{"decision":"suggest","reason":"Одиночный скачок между двумя точными замерами."}'
    const provider = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      async fetch(request) {
        requests++
        payload = await request.text()
        return Response.json({
          model: DEFAULT_AI_MODEL,
          choices: [{ message: { content: decision } }],
          usage: { prompt_tokens: 100, completion_tokens: 20 },
        })
      },
    })
    const apiUrl = process.env.AI_HUBMIX_API_URL
    const apiKey = process.env.AI_HUBMIX_KEY
    process.env.AI_HUBMIX_API_URL = provider.url.href
    process.env.AI_HUBMIX_KEY = 'test-key'
    const from = Date.parse('2026-11-12T10:00:00Z')
    const sessionId = crypto.randomUUID()
    const fixes = [30, 30.0014, 30.00004].map((lng, index) => ({
      userId: owner.id,
      sessionId,
      clientPointId: crypto.randomUUID(),
      tsUtc: new Date(from + index * 5000),
      lat: 0,
      lng,
      accuracy: index === 1 ? 60 : 8,
    }))
    const input = { dayUtc: '2026-11-12', timeZone: 'UTC', sessionId, startedAt: from + 5000, endedAt: from + 10000 }
    try {
      await db.insert(trackPoints).values(fixes)
      const getDay = () => trackingService.getDay(owner.id, input)
      expect((await analyzeTrackQuality(owner.id, crypto.randomUUID(), input)).action).toBeNull()
      expect(requests).toBe(0)
      expect(await analyzeTrackQuality(owner.id, owner.id, input)).toMatchObject({ action: 'exclude-spike', affectedFixes: 1 })
      expect(requests).toBe(1)
      expect(payload).not.toContain(sessionId)
      expect(payload).not.toContain('30.0014')
      expect(payload).not.toContain(String(from))
      expect(await db.select().from(llmTokenUsage).where(eq(llmTokenUsage.userId, owner.id))).toHaveLength(1)
      expect((await getDay()).points).toHaveLength(3)

      decision = '{"decision":"keep","reason":"Недостаточно признаков выброса."}'
      expect((await analyzeTrackQuality(owner.id, owner.id, input)).action).toBeNull()
      decision = '{"decision":"invent","reason":"Заменить координаты."}'
      await expect(analyzeTrackQuality(owner.id, owner.id, input)).rejects.toThrow('ИИ не вернул корректный результат')

      const correction = { id: crypto.randomUUID(), sessionId, startedAt: input.startedAt, endedAt: input.endedAt, activity: 'unknown' as const, geometryAction: 'exclude-spike' as const }
      await expect(saveCorrectionBatch(owner.id, { ...input, additions: [{ ...correction, geometryAction: 'collapse-drift' }], removals: [] })).rejects.toThrow()
      await saveCorrectionBatch(owner.id, { ...input, additions: [correction], removals: [] })
      const corrected = await getDay()
      expect(corrected.points.map(p => p.clientPointId)).toEqual([fixes[0].clientPointId, fixes[2].clientPointId])
      expect(corrected.rawPoints?.map(p => p.lng)).toEqual(fixes.map(p => p.lng))
      expect((await analyzeTrackQuality(owner.id, owner.id, input)).action).toBeNull()
      expect(requests).toBe(3)

      await saveCorrectionBatch(owner.id, { ...input, additions: [], removals: [correction.id] })
      expect((await getDay()).points.map(p => p.lng)).toEqual(fixes.map(p => p.lng))

      const manual = { ...correction, id: crypto.randomUUID(), endedAt: correction.startedAt, point: true, geometryAction: 'exclude-manual' as const }
      await saveCorrectionBatch(owner.id, { ...input, additions: [manual], removals: [] })
      const excluded = await getDay()
      expect(excluded.points.map(p => p.clientPointId)).toEqual([fixes[0].clientPointId, fixes[2].clientPointId])
      expect(excluded.rawPoints?.map(p => p.lng)).toEqual(fixes.map(p => p.lng))
      await saveCorrectionBatch(owner.id, { ...input, additions: [], removals: [manual.id] })
      expect((await getDay()).points).toHaveLength(3)

      const movingSession = crypto.randomUUID()
      const movingTrack = [[5, 0, 0, 29], [12, 25, 45, 60], [27, 100, -45, 60], [42, 170, 44, 60], [55, 230, 0, 32]]
        .map(([second, along, across, accuracy]) => ({
          userId: owner.id,
          sessionId: movingSession,
          clientPointId: crypto.randomUUID(),
          tsUtc: new Date(from + second * 1000),
          lat: across / 111_195,
          lng: 30 + along / 111_195,
          accuracy,
        }))
      await db.insert(trackPoints).values(movingTrack)
      const movement = { ...input, sessionId: movingSession, startedAt: from + 12_000, endedAt: from + 55_000 }
      decision = '{"decision":"suggest","reason":"Неточные точки отклоняются в обе стороны от короткого участка."}'
      expect(await analyzeTrackQuality(owner.id, owner.id, movement)).toMatchObject({ action: 'smooth-drift', affectedFixes: 3 })
      expect(requests).toBe(4)
      expect(payload).not.toContain(movingSession)
      expect(payload).toContain('anchorDistanceM')
      const smoothing = { ...correction, id: crypto.randomUUID(), sessionId: movingSession, startedAt: movement.startedAt, endedAt: movement.endedAt, geometryAction: 'smooth-drift' as const }
      await saveCorrectionBatch(owner.id, { ...movement, additions: [smoothing], removals: [] })
      const smoothed = await getDay()
      expect(smoothed.points.filter(p => p.sessionId === movingSession).map(p => p.lat)).toEqual([0, 0, 0, 0, 0])
      expect(smoothed.rawPoints?.filter(p => p.sessionId === movingSession).map(p => p.lat)).toEqual(movingTrack.map(p => p.lat))

      const line = crypto.randomUUID()
      const lineStart = from + 600_000
      const continuous = Array.from({ length: 21 }, (_, i) => ({
        ...fixes[0],
        clientPointId: crypto.randomUUID(),
        sessionId: line,
        tsUtc: new Date(lineStart + i * 3000),
        lng: 30 + i * 24 / 111_195,
        accuracy: i === 10 ? 50 : 6,
        speed: 8,
        deviceActivity: 'vehicle' as const,
      }))
      await db.insert(trackPoints).values(continuous)
      const issue = { ...input, sessionId: line, startedAt: lineStart + 21_000, endedAt: lineStart + 39_000 }
      const check = async (choice: object) => {
        decision = JSON.stringify({ reason: 'Проверка ответа', ...choice })
        return analyzeTrackQuality(owner.id, owner.id, issue)
      }
      for (const excludeOffsets of [[7, 8, 9, 10, 11, 12, 13], [9], [10, 99], [3]]) {
        expect(await check({ decision: 'exclude_points', excludeOffsets })).toMatchObject({ action: null, affectedFixes: 0, insufficient: true })
      }
      expect(await check({ decision: 'exclude_points', excludeOffsets: [10] })).toMatchObject({ action: 'exclude-manual', excludedTimestamps: [lineStart + 30_000] })
      expect(await check({ decision: 'insufficient' })).toMatchObject({ insufficient: true })
      expect(await check({ decision: 'keep' })).toMatchObject({ insufficient: false })
      const proposeMetro = { decision: 'set_activity', suggestedActivity: 'metro' }
      expect(await check(proposeMetro)).toMatchObject({ insufficient: true })
      const labels = [0, 14].map(i => ({
        id: crypto.randomUUID(),
        sessionId: line,
        activity: 'metro' as const,
        startedAt: lineStart + i * 3000,
        endedAt: lineStart + (i + 6) * 3000,
      }))
      await saveCorrectionBatch(owner.id, { ...issue, additions: labels, removals: [] })
      expect(await check(proposeMetro)).toMatchObject({ suggestedActivity: 'metro' })
      const evidence = JSON.parse(JSON.parse(payload).messages.at(-1).content)
      expect(evidence).toMatchObject({ prevActivity: 'metro', nextActivity: 'metro' })
      expect(evidence.samples[0].manual).toBe(true)
      expect(payload).not.toContain(line)

      const tunnel = { ...input, sessionId: crypto.randomUUID(), startedAt: from + 1_800_000, endedAt: from + 2_280_000, metroGap: true }
      await db.insert(trackPoints).values([
        { ...fixes[0], sessionId: tunnel.sessionId, clientPointId: crypto.randomUUID(), tsUtc: new Date(tunnel.startedAt), lat: 25.032943, lng: 121.543551 },
        { ...fixes[0], sessionId: tunnel.sessionId, clientPointId: crypto.randomUUID(), tsUtc: new Date(tunnel.endedAt), lat: 25.046255, lng: 121.517532 },
      ])
      const beforeGap = requests
      expect(await analyzeTrackQuality(owner.id, owner.id, { ...tunnel, metroGap: false })).toMatchObject({ insufficient: true })
      expect(requests).toBe(beforeGap)
      decision = JSON.stringify({ decision: 'suggest', index: 99, reason: 'Некорректный индекс.' })
      expect(await analyzeTrackQuality(owner.id, owner.id, tunnel)).toMatchObject({ insufficient: true })
      decision = JSON.stringify({ decision: 'suggest', index: 0, reason: 'Время в пути подходит.' })
      const recommendation = await analyzeTrackQuality(owner.id, owner.id, tunnel)
      expect(recommendation).toMatchObject({ action: null, affectedFixes: 0, metroRouteKey: expect.stringContaining('tw-taipei-r/') })
      expect(JSON.parse(JSON.parse(payload).messages.at(-1).content)).toMatchObject({ minutes: 8, options: [{ index: 0, stops: 5 }] })
      for (const privateData of [tunnel.sessionId, String(tunnel.startedAt), '25.032943', '121.517532', 'Daan', 'tw-taipei'])
        expect(payload).not.toContain(privateData)
      expect((await getDay()).corrections.some(c => c.metroRoute)).toBe(false)

      // Two lines share the first pair of stations. Only EW continues to Bugis.
      const departure = from + 4_800_550
      const arrival = departure + 73_557
      const onward = arrival + 72_183
      const destination = onward + 89_297
      const gap = { ...tunnel, sessionId: crypto.randomUUID(), startedAt: departure, endedAt: arrival }
      const fix = (time: number, lat: number, lng: number, accuracy: number) => ({
        ...fixes[0],
        sessionId: gap.sessionId,
        tsUtc: new Date(time),
        lat,
        lng,
        accuracy,
        clientPointId: crypto.randomUUID(),
      })
      const cityHall = (time: number, accuracy: number) => fix(time, 1.292933, 103.852609, accuracy)
      await db.insert(trackPoints).values([fix(departure, 1.284067, 103.851459, 7), cityHall(arrival, 52.4)])
      const beforeSupport = requests
      expect(await analyzeTrackQuality(owner.id, owner.id, gap)).toMatchObject({ insufficient: true })
      expect(requests).toBe(beforeSupport)

      const support = arrival + 6666
      await db.insert(trackPoints).values([
        cityHall(support, 26.174),
        cityHall(arrival + 27_000, 5),
        cityHall(arrival + 51_000, 5),
        cityHall(onward, 5),
        fix(destination, 1.300627, 103.855839, 23.7),
      ])
      const exit = Math.floor(destination / 1000) * 1000
      await saveCorrectionBatch(owner.id, { ...gap, removals: [], additions: [
        { id: crypto.randomUUID(), sessionId: gap.sessionId, startedAt: arrival, endedAt: support, activity: 'still' },
        { id: crypto.randomUUID(), sessionId: gap.sessionId, startedAt: exit, endedAt: exit + 59_000, activity: 'walk' },
      ] })
      expect(await analyzeTrackQuality(owner.id, owner.id, gap)).toMatchObject({ metroRouteKey: expect.stringContaining('sg-singapore-line-ew/') })
      expect(requests).toBe(beforeSupport + 1)
      expect(JSON.parse(JSON.parse(payload).messages.at(-1).content)).toMatchObject({
        arrivalConfirmation: { afterSeconds: 7, accuracyM: 26, offsetM: 0 },
        options: [{ index: 0, continuesLine: true }, { index: 1, continuesLine: false }],
      })
      for (const privateData of [gap.sessionId, String(arrival), '1.292933', '103.852609', 'City Hall', 'sg-singapore'])
        expect(payload).not.toContain(privateData)
      expect((await getDay()).corrections.some(c => c.metroRoute)).toBe(false)

      // A different recording that fills the gap must also veto the AI request.
      await db.insert(trackPoints).values({ ...cityHall(arrival - 20_000, 5), sessionId: crypto.randomUUID() })
      expect(await analyzeTrackQuality(owner.id, owner.id, gap)).toMatchObject({ insufficient: true })
      expect(requests).toBe(beforeSupport + 1)

      const beforeJump = requests
      const jump = { ...input, sessionId: crypto.randomUUID(), startedAt: from + 3_600_000, endedAt: from + 3_615_000 }
      await db.insert(trackPoints).values([0, 4, 8, 212, 216, 220].map((meters, i) => ({
        ...fixes[0],
        sessionId: jump.sessionId,
        clientPointId: crypto.randomUUID(),
        tsUtc: new Date(jump.startedAt + i * 3000),
        lng: 30 + meters / 111_195,
        speed: null,
      })))
      expect(await analyzeTrackQuality(owner.id, owner.id, jump)).toMatchObject({ action: null, insufficient: true })
      expect(requests).toBe(beforeJump)
    }
    finally {
      await provider.stop(true)
      if (apiUrl === undefined)
        delete process.env.AI_HUBMIX_API_URL
      else
        process.env.AI_HUBMIX_API_URL = apiUrl
      if (apiKey === undefined)
        delete process.env.AI_HUBMIX_KEY
      else
        process.env.AI_HUBMIX_KEY = apiKey
      await db.delete(users).where(eq(users.id, owner.id))
      await db.delete(plans).where(eq(plans.id, plan.id))
      await pool.end()
    }
  })
})
