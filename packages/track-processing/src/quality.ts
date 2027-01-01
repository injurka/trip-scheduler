import { isSpatialJump, markPositionJumps, recordingGapThresholdMs, shortGpsExcursions } from './continuity'

export { isRecordingBreak, recordingGapThresholdMs } from './continuity'

export interface TrackQualityPoint {
  lat?: number
  lng?: number
  samplingIntervalMs?: number | null
  tsUtc: number
  sessionId: string
  accuracy?: number | null
  speed?: number | null
  activity?: string
  deviceActivity?: string | null
  deviceActivityConfidence?: number | null
}
export interface TrackQualityIssue {
  kind: 'pause' | 'accuracy' | 'activity'
  positionJump?: boolean
  sessionId: string
  startedAt: number
  endedAt: number
  points: number
}

/** Older imports have no sampling metadata. Only infer cadence from repeated regular fixes. */
export function inferSamplingInterval(points: readonly Pick<TrackQualityPoint, 'tsUtc' | 'samplingIntervalMs'>[]) {
  if (points.length < 5 || points.some(point => point.samplingIntervalMs != null))
    return
  const deltas = points.slice(1).map((point, index) => point.tsUtc - points[index].tsUtc)
  const interval = deltas[0]
  if (interval > 15_000 && interval <= 90_000 && deltas.every(dt => Math.abs(dt - interval) <= interval * 0.1))
    return interval
}

export function withSamplingInterval<T extends Pick<TrackQualityPoint, 'tsUtc' | 'samplingIntervalMs'>>(points: T[]): T[] {
  const interval = inferSamplingInterval(points)
  return interval ? points.map(point => ({ ...point, samplingIntervalMs: interval })) : points
}

function coveredTime(ranges: [number, number][]) {
  let total = 0
  let end = -Infinity
  for (const [from, to] of ranges.sort((a, b) => a[0] - b[0])) {
    total += Math.max(0, to - Math.max(from, end))
    end = Math.max(end, to)
  }
  return total
}

/** Durations use measured edges within one session, never time between recordings. */
export function recordingQuality(points: readonly TrackQualityPoint[], corrections: readonly { id: string }[] = []) {
  const bySession = new Map<string, TrackQualityPoint[]>()
  for (const point of points) {
    const group = bySession.get(point.sessionId) ?? []
    group.push(point)
    bySession.set(point.sessionId, group)
  }
  let gapCount = 0
  const measured: [number, number][] = []
  let inaccuratePoints = 0
  let unknownAccuracyPoints = 0
  const recordings: [number, number][] = []
  let inaccurateDurationMs = 0
  const issues: TrackQualityIssue[] = []
  for (const [sessionId, group] of bySession) {
    const sorted = withSamplingInterval([...group].sort((a, b) => a.tsUtc - b.tsUtc))
    const located = sorted.every((p): p is TrackQualityPoint & { lat: number, lng: number } => p.lat != null && p.lng != null)
      ? markPositionJumps(sorted)
      : undefined
    let excursions: Set<number> | undefined
    let start = sorted[0].tsUtc
    recordings.push([start, sorted.at(-1)!.tsUtc])
    let inaccurate: TrackQualityIssue | undefined
    for (let i = 0; i < sorted.length; i++) {
      const point = sorted[i]
      const previous = sorted[i - 1]
      const gap = previous ? point.tsUtc - previous.tsUtc : 0
      let positionJump = false
      if (located && previous && gap <= recordingGapThresholdMs(previous) && isSpatialJump(located[i - 1], located[i])) {
        excursions ??= shortGpsExcursions(located)
        positionJump = !excursions.has(i - 1) && !excursions.has(i)
          && (previous.accuracy ?? 100) <= 35 && (point.accuracy ?? 100) <= 35
      }
      if (previous && (gap > recordingGapThresholdMs(previous) || positionJump)) {
        gapCount++
        measured.push([start, previous.tsUtc])
        start = point.tsUtc
        issues.push({ kind: 'pause', sessionId, startedAt: previous.tsUtc, endedAt: point.tsUtc, points: 0, ...(positionJump && { positionJump }) })
        inaccurate = undefined
      }
      if (point.accuracy == null)
        unknownAccuracyPoints++
      if (point.accuracy != null && point.accuracy > 35) {
        inaccuratePoints++
        if (!inaccurate) {
          inaccurate = { kind: 'accuracy', sessionId, startedAt: point.tsUtc, endedAt: point.tsUtc, points: 0 }
          issues.push(inaccurate)
        }
        inaccurate.points++
        inaccurate.endedAt = point.tsUtc
        const next = sorted[i + 1]
        if (next && next.tsUtc - point.tsUtc <= recordingGapThresholdMs(point)) {
          inaccurateDurationMs += next.tsUtc - point.tsUtc
          inaccurate.endedAt = next.tsUtc
        }
      }
      else {
        inaccurate = undefined
      }
    }
    measured.push([start, sorted.at(-1)!.tsUtc])
  }
  const durationMs = coveredTime(recordings)
  const gapDurationMs = durationMs - coveredTime(measured)
  return {
    gapCount,
    gapDurationMs,
    inaccurateSections: issues.filter(i => i.kind === 'accuracy').length,
    inaccuratePoints,
    unknownAccuracyPoints,
    manualCorrections: new Set(corrections.map(c => c.id)).size,
    durationMs,
    inaccurateDurationMs,
    gapPercent: durationMs ? gapDurationMs / durationMs * 100 : 0,
    inaccuratePercent: durationMs ? inaccurateDurationMs / durationMs * 100 : 0,
    issues: issues.sort((a, b) => a.startedAt - b.startedAt),
  }
}

/** Evidence, rather than a claim that a speed alone proves a transport type. */
export function classificationExplanation(point: TrackQualityPoint, previous?: TrackQualityPoint, next?: TrackQualityPoint): string {
  if ((previous && previous.sessionId !== point.sessionId) || (next && next.sessionId !== point.sessionId))
    return 'Граница отдельных записей. Движение между ними не определяется.'
  if ((previous && point.tsUtc - previous.tsUtc > recordingGapThresholdMs(previous)) || (next && next.tsUtc - point.tsUtc > recordingGapThresholdMs(point)))
    return 'Пауза в записи. Причина отсутствия замеров неизвестна; потеря GPS не подтверждена.'
  if (point.accuracy != null && point.accuracy > 35)
    return 'Низкая точность GPS: смещение может быть вызвано погрешностью координат.'
  if (point.deviceActivity === 'still' && (point.deviceActivityConfidence ?? 0) >= 60 && (point.speed ?? 0) > 2)
    return 'Датчик активности сообщает покой, а GPS — движение. Сигналы противоречат друг другу.'
  if (point.activity && point.activity !== 'unknown')
    return 'Автоматическая оценка по участку маршрута: согласованность координат, скорости и доступных сигналов датчика активности.'
  return 'Недостаточно согласованных замеров для уверенного определения движения. Скорость сама по себе не доказывает тип активности.'
}
