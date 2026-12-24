import { z } from 'zod'

// Polyline5 stores alternating signed latitude and longitude deltas.
export function validRoadPolyline(value: string) {
  let lat = 0
  let lng = 0
  let count = 0
  let delta = 0
  let shift = 0
  let moved = false
  for (const char of value) {
    const byte = char.charCodeAt(0) - 63
    if (byte < 0 || byte > 63 || shift > 25)
      return false
    delta |= (byte & 31) << shift
    if (byte >= 32) {
      shift += 5
      continue
    }
    const change = (delta & 1) ? ~(delta >>> 1) : delta >>> 1
    if (count >= 2 && change)
      moved = true
    if (count++ % 2)
      lng += change
    else
      lat += change
    if (Math.abs(lat) > 9000000 || Math.abs(lng) > 18000000)
      return false
    shift = delta = 0
  }
  return !shift && count % 2 === 0 && moved
}

const key = z.string().regex(/^[a-f0-9]{64}$/)
const trip = z.object({ tripId: z.string().uuid() })
export const readRoadCache = trip.extend({ keys: z.array(key).min(1).max(50) })
export const writeRoadCache = trip.extend({
  routes: z.array(z.object({
    key,
    geometry: z.string().max(65536).refine(validRoadPolyline),
    distance: z.number().int().min(0).max(100000000),
    duration: z.number().int().min(0).max(100000000),
    savedAt: z.number().int().positive(),
  })).min(1).max(10),
})
