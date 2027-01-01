import type { TrackPoint } from './tracking-types'
import { measuredStepM, prepareTrack } from '@limiteddissolve/track-processing'

const revisionWindowMs = 180_000
const stopContextMs = 90_000

/** Arrival timestamps own edges. Keeping context before the cutoff avoids counting a boundary twice. */
export class SessionDistance {
  private measurements: TrackPoint[] = []
  private through = -Infinity
  private settledM = 0
  private totalM = 0

  get meters() {
    return this.totalM
  }

  reset(meters = 0, anchor: TrackPoint | null = null) {
    this.measurements = anchor ? [anchor] : []
    this.through = anchor?.tsUtc ?? -Infinity
    this.settledM = this.totalM = Number.isFinite(meters) ? Math.max(0, meters) : 0
  }

  private collect(points: TrackPoint[]) {
    for (const point of points) {
      const last = this.measurements.at(-1)

      if (last && (point.sessionId !== last.sessionId || point.tsUtc <= last.tsUtc))
        continue

      this.measurements.push(point)
    }
  }

  append(points: TrackPoint[]) {
    this.collect(points)
    const prepared = prepareTrack(this.measurements)
    const cutoff = (this.measurements.at(-1)?.tsUtc ?? 0) - revisionWindowMs
    let recent = 0

    for (let i = 1; i < prepared.length; i++) {
      const b = prepared[i]!

      if (b.tsUtc <= this.through)
        continue

      const step = measuredStepM(prepared[i - 1]!, b)

      if (b.tsUtc <= cutoff)
        this.settledM += step
      else
        recent += step
    }

    this.through = Math.max(this.through, cutoff)
    this.totalM = this.settledM + recent
    this.measurements = this.measurements.filter(p => p.tsUtc >= cutoff - stopContextMs)

    return prepared
  }
}
