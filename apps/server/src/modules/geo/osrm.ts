import { TRPCError } from '@trpc/server'
import { z } from 'zod'

export const roadRouteInput = z.object({
  mode: z.enum(['car', 'foot', 'bike']),
  coordinates: z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])).min(2).max(100),
})

const profiles = {
  car: { host: 'osrm-car', port: 5101, profile: 'driving' },
  foot: { host: 'osrm-foot', port: 5102, profile: 'foot' },
  bike: { host: 'osrm-bike', port: 5103, profile: 'bicycle' },
}

const routeResponse = z.object({
  code: z.literal('Ok'),
  routes: z.array(z.object({ geometry: z.string().min(1), distance: z.number(), duration: z.number() })).min(1),
})

export async function calculateRoadRoute({ mode, coordinates }: z.infer<typeof roadRouteInput>, signal?: AbortSignal) {
  const { host, port, profile } = profiles[mode]
  const origin = process.env.OSRM_NETWORK === 'docker' ? `http://${host}:5000` : `http://127.0.0.1:${port}`
  const path = coordinates.map(pair => pair.join(',')).join(';')
  // Do not snap points outside the installed region to a distant road.
  const radiuses = coordinates.map(() => 1000).join(';')
  const url = `${origin}/route/v1/${profile}/${path}?overview=full&geometries=polyline&steps=false&radiuses=${radiuses}`
  const timeout = AbortSignal.timeout(8000)

  try {
    const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
    const data = await response.json()

    if (data.code === 'NoRoute' || data.code === 'NoSegment')
      return { code: data.code as string, routes: [] }

    return routeResponse.parse(data)
  }
  catch {
    throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: 'Собственный сервер OSRM недоступен' })
  }
}
