import type { MapRoute } from '~/components/03.domain/trip-info/geolocation-section'
import { parseDateTime } from '@internationalized/date'
import { haversineM } from '~/shared/services/tracking/track-processing'

export type PostTrack = [number, number][][]

interface Segment {
  activity: string
  simplifiedPoints: { tsUtc: number, lat: number, lng: number }[]
}

// Only publish the selected geometry, never session IDs or individual timestamps.
export function extractPostTrack(
  segments: Segment[],
  day: string,
  zone: string,
  from: string,
  to: string,
): PostTrack {
  const start = parseDateTime(`${day}T${from}`).toDate(zone).getTime()
  const end = parseDateTime(`${day}T${to}`).toDate(zone, 'later').getTime() + 60000
  // The tracking service already separates recording gaps and applies corrections.
  const lines = segments
    .filter(segment => segment.activity !== 'still')
    .map(segment => segment.simplifiedPoints.filter(p => p.tsUtc >= start && p.tsUtc < end))
    .filter(line => line.length > 1)

  if (lines.length > 500)
    throw new Error('Слишком много участков. Выберите более короткий интервал.')

  const total = lines.reduce((sum, line) => sum + line.length, 0)
  const stride = total <= 10000 ? 1 : Math.ceil(total / (10000 - lines.length * 2))

  return lines.map(line => line
    .filter((_, i) => i % stride === 0 || i === line.length - 1)
    .map(p => [p.lng, p.lat]))
}

export function trackRoutes(track: PostTrack): MapRoute[] {
  return track.map((geometry, i) => ({
    id: `activity-track-${i}`,
    title: 'Трек активности',
    geometry,
    points: [],
    color: '#1376db',
    isVisible: true,
  }))
}

export function trackLength(track: PostTrack) {
  let meters = 0

  for (const line of track) {
    for (let i = 1; i < line.length; i++) {
      const [lng, lat] = line[i - 1]
      meters += haversineM(
        lat,
        lng,
        line[i][1],
        line[i][0],
      )
    }
  }

  return meters < 1000 ? `${Math.round(meters)} м` : `${(meters / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} км`
}
