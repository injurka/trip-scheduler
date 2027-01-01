import type { PendingReviewRequest } from '../src/components/05.modules/activity-tracking/lib/review-pending.worker'
import { afterEach, expect, it, vi } from 'vitest'
import { reviewPending } from '../src/components/05.modules/activity-tracking/lib/review-pending'

const start = Date.parse('2026-11-11T23:56:00Z')
const first = {
  sessionId: 'local',
  clientPointId: 'a',
  tsUtc: start,
  lat: 25.032943,
  lng: 121.543551,
  localPending: true,
  accuracy: 6,
  speed: null,
  bearing: null,
  altitude: null,
  activity: 'unknown' as const,
  activityConfidence: 0,
}
const data: PendingReviewRequest = {
  day: '2026-11-12',
  points: [first, {
    ...first,
    clientPointId: 'b',
    tsUtc: start + 480000,
    lat: 25.046255,
    lng: 121.517532,
  }],
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('reports an offline pause at known stations without inventing distance or asserting a metro journey', async () => {
  const post = vi.fn()
  vi.stubGlobal('onmessage', null)
  vi.stubGlobal('postMessage', post)
  await import('../src/components/05.modules/activity-tracking/lib/review-pending.worker')
  globalThis.onmessage?.call(window, new MessageEvent('message', { data }))
  expect(post).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    dayUtc: data.day,
    hasData: true,
    totalDistanceM: 0,
    gapDurationMs: 480000,
    estimatedMetroDistanceM: 0,
    review: { count: 0, metroTrips: 0, metroDurationMs: 0, pauses: 1 },
  }))
})

it.each(['abort', 'timeout', 'clone-error'])('terminates pending review and its timeout on %s', async (reason) => {
  vi.useFakeTimers()
  const terminate = vi.fn()
  const controller = new AbortController()
  vi.stubGlobal('Worker', class {
    terminate = terminate
    postMessage() {
      if (reason === 'clone-error')
        throw new Error('DataCloneError')
    }
  })
  const rejected = expect(reviewPending(data, controller.signal)).rejects.toThrow('Не удалось проверить локальные точки')

  if (reason === 'timeout')
    await vi.advanceTimersByTimeAsync(30_000)
  else if (reason === 'abort')
    controller.abort()

  await rejected
  controller.abort()
  expect(terminate).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})
