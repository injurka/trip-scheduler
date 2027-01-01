import type { ActivityCorrection } from './corrections'
import type { TrackPoint } from './index'
import type { ReviewPoint } from './metro'
import type { MetroMatcher, MetroReview } from './metro-review'
import type { TrackQualityIssue } from './quality'
import { isTrackBreak, markPositionJumps } from './continuity'
import { haversineM } from './distance'
import { hasCoherentTrackGeometry, trackGeometryContextMs } from './geometry-corrections'
import { activeMetroRoutes, activityBridges } from './metro'
import { reviewMetroGaps } from './metro-review'
import { withSamplingInterval } from './quality'
import { upperTimeIndex } from './time-index'

export const maxReviewDurationMs = 300_000
export type ReviewFix = ReviewPoint & Pick<TrackPoint, 'accuracy' | 'speed' | 'deviceActivity'>
export type ActivityBridge = ReturnType<typeof activityBridges>[number]
export type ReviewFinding
  = | { category: 'bridge', issue: TrackQualityIssue, bridge: ActivityBridge }
    | { category: 'gap', issue: TrackQualityIssue, displacementM?: number }
    | { category: 'metro', issue: TrackQualityIssue, metro: MetroReview }
    | { category: 'activity' | 'glitch', issue: TrackQualityIssue, context: ReviewFix[], correction?: ActivityCorrection }

export interface TrackReviewSummary {
  count: number
  pauses: number
  metroTrips: number
  metroDurationMs: number
}

function groupedIssues(issues: TrackQualityIssue[]) {
  const groups: TrackQualityIssue[] = []
  const lastBySession = new Map<string, TrackQualityIssue>()

  for (const issue of issues) {
    const previous = lastBySession.get(issue.sessionId)

    if (previous && canMergeAccuracyIssues(issue, previous)) {
      previous.endedAt = Math.max(previous.endedAt, issue.endedAt)
      previous.points += issue.points
    }
    else {
      const group = { ...issue }
      groups.push(group)
      lastBySession.set(issue.sessionId, group)
    }
  }

  return groups
}
function canMergeAccuracyIssues(issue: TrackQualityIssue, previous: TrackQualityIssue): boolean {
  return issue.kind === 'accuracy'
    && previous.kind === 'accuracy'
    && issue.startedAt - previous.endedAt <= 20_000
    && issue.endedAt - previous.startedAt <= maxReviewDurationMs
}
function isUnknownRunPoint(p: ReviewFix | undefined): boolean {
  return Boolean(p && p.activity === 'unknown' && p.activitySource !== 'manual')
}
function buildUnknownRunIssue(
  sessionId: string,
  first: ReviewFix,
  last: ReviewFix,
  count: number,
  existing: TrackQualityIssue[],
): TrackQualityIssue | null {
  const dur = last.tsUtc - first.tsUtc
  const dist = haversineM(
    first.lat,
    first.lng,
    last.lat,
    last.lng,
  )

  if (dur < 15_000 || dur > maxReviewDurationMs || dist < 35)
    return null

  const overlaps = existing.some(g =>
    g.sessionId === sessionId && g.kind === 'accuracy' && g.startedAt <= last.tsUtc && g.endedAt >= first.tsUtc)

  return overlaps
    ? null
    : {
        kind: 'accuracy',
        sessionId,
        startedAt: first.tsUtc,
        endedAt: last.tsUtc,
        points: count,
      }
}
function collectSessionUnknownRuns(sessionId: string, pts: ReviewFix[], existing: TrackQualityIssue[]): TrackQualityIssue[] {
  const found: TrackQualityIssue[] = []
  let runStart = -1

  for (let i = 0; i <= pts.length; i++) {
    if (runStart >= 0 && pts[i] && isTrackBreak(pts[i - 1], pts[i])) {
      const run = buildUnknownRunIssue(
        sessionId,
        pts[runStart]!,
        pts[i - 1]!,
        i - runStart,
        existing,
      )

      if (run)
        found.push(run)

      runStart = -1
    }

    if (isUnknownRunPoint(pts[i])) {
      if (runStart < 0)
        runStart = i

      continue
    }

    if (runStart < 0)
      continue

    const candidate = buildUnknownRunIssue(
      sessionId,
      pts[runStart]!,
      pts[i - 1]!,
      i - runStart,
      existing,
    )

    if (candidate)
      found.push(candidate)

    runStart = -1
  }

  return found
}
function gapDisplacement(points: ReviewFix[], issue: TrackQualityIssue) {
  const a = points[upperTimeIndex(points, issue.startedAt) - 1]
  const b = points[upperTimeIndex(points, issue.endedAt) - 1]

  if (a?.tsUtc !== issue.startedAt || b?.tsUtc !== issue.endedAt)
    return

  return Math.round(haversineM(
    a.lat,
    a.lng,
    b.lat,
    b.lng,
  ))
}

function reviewBridge(bridge: ActivityBridge, issues: TrackQualityIssue[], corrections: ActivityCorrection[]): ReviewFinding | undefined {
  const { sessionId, startedAt, endedAt, activity } = bridge
  const overlap = (c: Pick<TrackQualityIssue, 'sessionId' | 'startedAt' | 'endedAt'>) =>
    c.sessionId === sessionId && c.endedAt > startedAt && c.startedAt < endedAt
  if (issues.some(overlap) || corrections.some(c => overlap(c) && (c.geometryAction || c.metroRoute || c.activity !== activity)))
    return
  return { category: 'bridge', bridge, issue: { sessionId, startedAt, endedAt, kind: 'activity', points: 0 } }
}

function reviewSignal(issue: TrackQualityIssue, pts: ReviewFix[], unknown: boolean, corrections: ActivityCorrection[]): ReviewFinding | undefined {
  const start = upperTimeIndex(pts, issue.startedAt - trackGeometryContextMs - 1)
  const end = upperTimeIndex(pts, issue.endedAt + trackGeometryContextMs)
  const context = pts.slice(start, end)
  if (!unknown && hasCoherentTrackGeometry(context, issue.startedAt, issue.endedAt))
    return
  const matching = corrections.filter(c => !c.metroRoute && c.sessionId === issue.sessionId
    && c.startedAt <= issue.endedAt && c.endedAt >= issue.startedAt)
  const correction = matching.find(c => c.geometryAction) ?? matching.find(c => c.activity !== 'unknown')
  return { issue, category: unknown ? 'activity' : 'glitch', context, correction }
}

/** The history, completed recording and day player share the same shortlist before any optional AI review. */
export function trackReviewFindings(
  points: ReviewFix[],
  issues: TrackQualityIssue[],
  corrections: ActivityCorrection[] = [],
  metroReviews?: Map<number, MetroReview>,
): ReviewFinding[] {
  const bySession = new Map<string, ReviewFix[]>()
  for (const point of points) {
    const list = bySession.get(point.sessionId) ?? []
    list.push(point)
    bySession.set(point.sessionId, list)
  }
  const groups = groupedIssues(issues)
  const confirmed = activeMetroRoutes(points, corrections)
  const result: ReviewFinding[] = []
  for (const [id, list] of bySession) {
    const ordered = markPositionJumps(withSamplingInterval(list.sort((a, b) => a.tsUtc - b.tsUtc)))
    bySession.set(id, ordered)
    const bridges: ReviewFinding[] = []
    for (const bridge of activityBridges(ordered, confirmed)) {
      const item = reviewBridge(bridge, groups, corrections)
      if (item)
        bridges.push(item)
    }
    result.push(...bridges)
    for (const issue of collectSessionUnknownRuns(id, ordered, groups)) {
      if (bridges.some(b => b.issue.startedAt <= issue.startedAt && b.issue.endedAt >= issue.endedAt))
        continue
      const item = reviewSignal(issue, ordered, true, corrections)
      if (item)
        result.push(item)
    }
  }
  for (const issue of groups) {
    const fixes = bySession.get(issue.sessionId) ?? []
    if (issue.kind !== 'pause') {
      const item = reviewSignal(issue, fixes, false, corrections)
      if (item)
        result.push(item)
      continue
    }
    const metro = metroReviews?.get(issue.startedAt)
    if (metro?.routes.length) {
      result.push({ category: 'metro', metro, issue })
      continue
    }
    const displacementM = gapDisplacement(fixes, issue)
    if (displacementM === undefined || displacementM > 45)
      result.push({ category: 'gap', issue, displacementM })
  }
  return result.sort((a, b) => a.issue.startedAt - b.issue.startedAt)
}

export function summarizeTrackReview(points: ReviewFix[], issues: TrackQualityIssue[], corrections: ActivityCorrection[], match?: MetroMatcher) {
  const metro = reviewMetroGaps(points, issues, corrections, match)
  const findings = trackReviewFindings(points, issues, corrections, metro)
  const summary: TrackReviewSummary = { count: 0, pauses: 0, metroTrips: 0, metroDurationMs: 0 }
  for (const item of findings) {
    const { issue } = item
    if (item.category === 'gap') {
      summary.pauses++
      continue
    }
    if (item.category === 'metro') {
      if (item.metro.saved || item.metro.readOnly)
        continue
      const group = item.metro.journey
      if (group && group.legs[0].issue.startedAt !== issue.startedAt)
        continue
      summary.metroTrips++
      summary.metroDurationMs += group?.gapDurationMs ?? issue.endedAt - issue.startedAt
    }
    if ('correction' in item && item.correction)
      continue
    summary.count++
  }
  return summary
}
