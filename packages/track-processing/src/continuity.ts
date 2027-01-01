import { haversineM } from './distance'

export function recordingGapThresholdMs(previous: { samplingIntervalMs?: number | null }) {
  const interval = previous.samplingIntervalMs ?? 3000
  return Math.max(30_000, interval * 2 + 15_000)
}

interface TimedFix { tsUtc: number, sessionId?: string, samplingIntervalMs?: number | null }

export function isRecordingBreak(previous: TimedFix, next: TimedFix) {
  return previous.sessionId !== next.sessionId || next.tsUtc - previous.tsUtc > recordingGapThresholdMs(previous)
}

interface Fix extends TimedFix { lat: number, lng: number, accuracy?: number | null, speed?: number | null, jumpFromTs?: number }

const distance = (a: Fix, b: Fix) => haversineM(a.lat, a.lng, b.lat, b.lng)

// Keep the time-only test separate. Outlier detection must still see both
// edges of a brief jump before deciding whether it is a real discontinuity.
function slowEdge(a: Fix, b: Fix) {
  const seconds = (b.tsUtc - a.tsUtc) / 1000
  return a.sessionId === b.sessionId && seconds > 0 && seconds <= 10
    && (a.accuracy ?? 100) <= 35 && (b.accuracy ?? 100) <= 35
    && (a.speed ?? 0) <= 8 && (b.speed ?? 0) <= 8
    && distance(a, b) <= seconds * 8 + Math.min(15, (a.accuracy ?? 0) + (b.accuracy ?? 0))
}

/**
 * Some providers omit speed altogether. A single very fast step between two
 * slow edges is suspect, whereas a sequence of fast train fixes stays intact.
 * The derived flag belongs to this exact pair and never changes a raw fix.
 */
export function markPositionJumps<T extends Fix>(points: T[]): T[] {
  let marked: T[] | undefined
  for (let i = 2; i < points.length - 1; i++) {
    const a = points[i - 1]
    const b = points[i]
    if ((a.speed != null && b.speed != null) || (b.tsUtc - a.tsUtc) > 10_000 || b.tsUtc <= a.tsUtc || a.sessionId !== b.sessionId)
      continue
    const meters = distance(a, b)
    if (meters < 140 || meters <= 32 * (b.tsUtc - a.tsUtc) / 1000 + (a.accuracy ?? 15) + (b.accuracy ?? 15))
      continue
    if (slowEdge(points[i - 2], a) && slowEdge(b, points[i + 1])) {
      marked ??= points.slice()
      marked[i] = { ...b, jumpFromTs: a.tsUtc }
    }
  }
  return marked ?? points
}

export function isSpatialJump(a: Fix, b: Fix, meters = distance(a, b)) {
  if (b.jumpFromTs === a.tsUtc)
    return true
  const seconds = (b.tsUtc - a.tsUtc) / 1000
  if (seconds <= 0 || meters < 140)
    return false
  const uncertainty = (a.accuracy ?? 15) + (b.accuracy ?? 15)
  const slow = a.speed != null && b.speed != null && a.speed <= 8 && b.speed <= 8
  const limit = slow ? 32 : 320
  return meters > limit * seconds + uncertainty
}

export function isTrackBreak(a: Fix, b: Fix) {
  return isRecordingBreak(a, b) || isSpatialJump(a, b)
}

/**
 * Short jumps to a displaced cluster and back can have excellent reported accuracy.
 * Require slow, consistent anchors and two physically implausible edges. A one-way
 * relocation, a real bend, a tunnel or a fast ride is not sufficient evidence.
 */
export function shortGpsExcursions(points: readonly Fix[]) {
  const excluded = new Set<number>()
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1]
    const first = points[i]
    const step = (first.tsUtc - a.tsUtc) / 1000
    if (step <= 0 || step > 10 || isRecordingBreak(a, first) || (a.accuracy ?? 100) > 35 || (a.speed ?? 0) > 12)
      continue
    const out = distance(a, first)
    if (out < Math.max(90, step * 32))
      continue

    for (let j = i + 1; j <= Math.min(i + 5, points.length - 1); j++) {
      const last = points[j - 1]
      const b = points[j]
      const elapsed = (b.tsUtc - a.tsUtc) / 1000
      const backStep = (b.tsUtc - last.tsUtc) / 1000
      if (elapsed > 25 || backStep <= 0 || isRecordingBreak(last, b) || (last.speed ?? 0) > 20)
        break
      if ((b.accuracy ?? 100) > 35 || (b.speed ?? 0) > 12)
        continue
      const back = distance(last, b)
      const net = distance(a, b)
      if (back < Math.max(90, backStep * 32) || net > Math.min(out, back) * 0.35 || net > 8 * elapsed + 15)
        continue
      // An isolated excursion has support outside the suspect group or independent speed evidence.
      const left = points[i - 2]
      const right = points[j + 1]
      if (!(a.speed != null && b.speed != null) && !(left && right && !isRecordingBreak(left, a) && !isRecordingBreak(b, right)
        && distance(left, a) < out / 3 && distance(b, right) < back / 3)) {
        continue
      }
      for (let k = i; k < j; k++)
        excluded.add(k)
      i = j
      break
    }
  }
  return excluded
}
