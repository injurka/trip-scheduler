import type { TrackPoint, TrackSegment } from './index'
import { pointAt } from './corrections'
import { windowFeatures } from './index'

function clip(segment: TrackSegment, from: number, to: number) {
  const points = segment.points
  if (from === points[0].tsUtc && to === points.at(-1)!.tsUtc)
    return segment

  const clipped = [pointAt(points, from), ...points.filter(p => p.tsUtc > from && p.tsUtc < to), pointAt(points, to)]
  const features = windowFeatures(clipped)
  const length = windowFeatures(points).distanceM
  features.distanceM = length ? segment.features.distanceM * features.distanceM / length : 0
  return { ...segment, points: clipped, features }
}

/** Choose one source per covered interval, retaining both tails and original raw measurements. */
export function resolveOverlaps(segments: TrackSegment[], sessions: Map<string, TrackPoint[]>) {
  const quality = new Map<string, number>()
  for (const [id, points] of sessions) {
    const errors = points.map(p => p.accuracy ?? Infinity).sort((a, b) => a - b)
    quality.set(id, errors[Math.floor(errors.length / 2)])
  }
  const events = segments.flatMap(segment => [
    { time: segment.points[0].tsUtc, start: true, segment },
    { time: segment.points.at(-1)!.tsUtc, start: false, segment },
  ]).sort((a, b) => a.time - b.time)
  const active = new Set<TrackSegment>()
  const spans: { from: number, to: number, segment: TrackSegment }[] = []
  let from = events[0]?.time ?? 0
  for (const event of events) {
    if (event.time > from && active.size) {
      const best = Array.from(active).sort((a, b) => {
        const first = a.points[0].sessionId
        const second = b.points[0].sessionId
        return quality.get(first)! - quality.get(second)! || first.localeCompare(second)
      })[0]
      const last = spans.at(-1)
      if (last && last.segment === best && last.to === from)
        last.to = event.time
      else
        spans.push({ from, to: event.time, segment: best })
    }
    from = event.time
    if (event.start)
      active.add(event.segment)
    else
      active.delete(event.segment)
  }
  return spans.map(span => clip(span.segment, span.from, span.to))
}
