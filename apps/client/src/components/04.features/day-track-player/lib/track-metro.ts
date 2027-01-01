import type { MetroPosition } from '@limiteddissolve/track-processing'
import type { DayData, RenderSegment } from '../models/types'
import { activeMetroRoutes, haversineM } from '@limiteddissolve/track-processing'

export type { MetroReview } from '@limiteddissolve/track-processing'
export { reviewMetroGaps } from '@limiteddissolve/track-processing'

export function metroRenderSegments(data: DayData): RenderSegment[] {
  if (data.isOriginal)
    return []

  const raw = data.rawPoints ?? data.points
  const routes = data.publicMetroRoutes ?? activeMetroRoutes(raw, data.corrections)

  if (!routes.length)
    return []

  const fixes = new Map(raw.map(p => [p.tsUtc, p]))

  return routes.flatMap(({ sessionId, startedAt: t0, endedAt: t1, metroRoute }) => {
    const a = fixes.get(t0)
    const b = fixes.get(t1)

    if (!a || !b || a.sessionId !== sessionId || b.sessionId !== sessionId)
      return []

    const path: MetroPosition[] = [[a.lng, a.lat], ...metroRoute.geometry, [b.lng, b.lat]]
    const cumulative = [0]

    for (let i = 1; i < path.length; i++) {
      const prev = path[i - 1]
      cumulative.push(cumulative[i - 1] + haversineM(
        prev[1],
        prev[0],
        path[i][1],
        path[i][0],
      ))
    }

    const total = cumulative.at(-1)!

    if (!total)
      return []

    const points = path.flatMap(([lng, lat], i) =>
      i && cumulative[i] === cumulative[i - 1] ? [] : [{ lng, lat, tsUtc: t0 + (t1 - t0) * (cumulative[i] / total) }])

    return [{
      t0,
      t1,
      activity: 'metro' as const,
      points,
      metroRoute,
      sessionId,
    }]
  })
}
