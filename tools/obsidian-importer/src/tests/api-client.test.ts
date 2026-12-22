import type { ActivitySectionGeolocation } from '../types'
import { afterEach, describe, expect, it } from 'bun:test'
import { ApiClient, ApiHttpError } from '../lib/api-client'

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const transitActivity: Parameters<ApiClient['createActivity']>[0] & { sections: ActivitySectionGeolocation[] } = {
  dayId: 'day-1',
  title: 'Автобус до Hinoki Village',
  startTime: '14:50',
  endTime: '15:20',
  tag: 'transport',
  sections: [{
    id: 'geo-1',
    type: 'geolocation',
    title: 'Chiayi Station → Hinoki Village',
    points: [],
    routes: [{
      id: 'route-1',
      title: 'Chiayi Station → Hinoki Village',
      points: [],
      transportMode: 'transit',
      isVisible: true,
    }],
  }],
}

describe('ApiClient activity validation', () => {
  it('never converts transit routes to car when an older API rejects the mode', async () => {
    const bodies: Array<typeof transitActivity> = []
    const warnings: string[] = []

    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      if (bodies.length === 1) {
        return jsonResponse({
          message: 'Input validation failed',
          code: 'BAD_REQUEST',
          issues: [{
            path: ['sections', 0, 'routes', 0, 'transportMode'],
            message: 'Invalid option: expected one of "foot"|"bike"|"car"',
            code: 'invalid_value',
          }],
        }, 400)
      }
      return jsonResponse({ id: 'activity-1' })
    }) as typeof fetch

    const client = new ApiClient('http://api.test', { onWarning: message => warnings.push(message) })
    await expect(client.createActivity(transitActivity)).rejects.toBeInstanceOf(ApiHttpError)
    expect(bodies).toHaveLength(1)
    expect(bodies[0].sections[0].routes[0].transportMode).toBe('transit')
    expect(warnings).toHaveLength(1)
  })

  it('keeps the original payload when the API accepts transit', async () => {
    const bodies: Array<typeof transitActivity> = []
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      return jsonResponse({ id: 'activity-1' })
    }) as typeof fetch

    const client = new ApiClient('http://api.test')
    await client.createActivity(transitActivity)

    expect(bodies).toHaveLength(1)
    expect(bodies[0].sections[0].routes[0].transportMode).toBe('transit')
  })

  it('does not retry unrelated validation errors and exposes the issue path', async () => {
    let calls = 0
    globalThis.fetch = (async () => {
      calls++
      return jsonResponse({
        message: 'Input validation failed',
        code: 'BAD_REQUEST',
        issues: [{ path: ['title'], message: 'Too big: expected string to have <=10 characters', code: 'too_big' }],
      }, 400)
    }) as unknown as typeof fetch

    const client = new ApiClient('http://api.test')

    try {
      await client.createActivity(transitActivity)
      throw new Error('expected createActivity to fail')
    }
    catch (error) {
      expect(error).toBeInstanceOf(ApiHttpError)
      expect((error as ApiHttpError).status).toBe(400)
      expect((error as Error).message).toContain('title: Too big')
    }
    expect(calls).toBe(1)
  })
})

describe('trip creation during a gateway outage', () => {
  it('recovers from a plain proxy 404 on POST /trips', async () => {
    let calls = 0
    globalThis.fetch = (async () => ++calls === 1
      ? new Response('404 page not found\n', { status: 404 })
      : jsonResponse({ id: 'trip' })) as unknown as typeof fetch
    const result = await new ApiClient('http://api.test').createTrip({ title: 'Test' })
    expect(result.id).toBe('trip')
    expect(calls).toBe(2)
  })
  it('does not replay a create after an application error or a lost response', async () => {
    let calls = 0
    globalThis.fetch = (async () => {
      if (++calls === 1)
        return jsonResponse({ message: 'Not Found' }, 404)
      throw new Error('ECONNRESET')
    }) as unknown as typeof fetch
    const api = new ApiClient('http://api.test')
    await expect(api.createTrip({ title: 'Test' })).rejects.toBeInstanceOf(ApiHttpError)
    await expect(api.createTrip({ title: 'Test' })).rejects.toThrow('Проверьте список поездок')
    expect(calls).toBe(2)
  })
})

it('reports a missing target trip without assuming a missing API route', async () => {
  const api = new ApiClient('http://api.test', {
    fetch: async () => jsonResponse({ error: 'Not Found' }, 404),
  })
  await expect(api.getTripById('trip-1')).rejects.toThrow('Путешествие trip-1 не найдено или недоступно')
  await expect(api.getTripDetails('trip-1')).rejects.toThrow('--trip-id')
  await expect(api.getTrips()).rejects.toThrow('Сервер не нашёл маршрут GET /trips')
})
