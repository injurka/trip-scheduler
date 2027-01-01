import type { ActivityCorrection, MetroReview, TrackGeometryAction, TrackQualityIssue } from '@limiteddissolve/track-processing'
import type { CorrectionChoice } from '../composables/use-track-correction-drafts'
import type { DayPoint } from '../models/types'
import type { QualityProposal } from './track-review-items'
import { canExcludeReviewFix, inspectTrackGeometry, trackGeometryContextMs } from '@limiteddissolve/track-processing'

interface ReviewContext {
  raw: DayPoint[]
  points: DayPoint[]
  corrections?: ActivityCorrection[]
  metro?: Map<number, MetroReview>
  issues: TrackQualityIssue[]
}

/** Validate against one snapshot. A stale leg must never leave a partial journey in the draft. */
export function prepareReviewChoices(proposals: QualityProposal[], context: ReviewContext) {
  const {
    raw,
    points,
    corrections,
    metro,
    issues,
  } = context
  function qualityChoice(issue: TrackQualityIssue, action: TrackGeometryAction): CorrectionChoice {
    const points = raw.filter(p => p.sessionId === issue.sessionId)

    if (corrections?.some(c => c.sessionId === issue.sessionId
      && c.startedAt <= issue.endedAt && c.endedAt >= issue.startedAt)) {
      throw new Error('Для этого участка уже есть правка GPS.')
    }

    if (action === 'exclude-manual')
      validateExclusion(points, issue)
    else
      validateAutomaticQualityChoice(points, issue, action)

    return {
      sessionId: issue.sessionId,
      startedAt: issue.startedAt,
      endedAt: issue.endedAt,
      point: issue.startedAt === issue.endedAt,
      activity: 'unknown',
      geometryAction: action,
    }
  }
  function validateExclusion(points: DayPoint[], issue: TrackQualityIssue) {
    const matches = points.filter(p => p.tsUtc === issue.startedAt)

    if (issue.startedAt !== issue.endedAt || matches.length !== 1 || matches[0].localPending
      || matches[0].activitySource === 'manual' || !canExcludeReviewFix(matches[0])) {
      throw new Error('Эту GPS-точку сейчас нельзя исключить.')
    }
  }
  function validateAutomaticQualityChoice(points: DayPoint[], issue: TrackQualityIssue, action: TrackGeometryAction) {
    if (points.some(p => p.localPending && p.tsUtc >= issue.startedAt - trackGeometryContextMs && p.tsUtc <= issue.endedAt + trackGeometryContextMs))
      throw new Error('Дождитесь синхронизации соседних GPS-точек.')

    const candidate = inspectTrackGeometry(points, issue.startedAt, issue.endedAt)

    if (candidate?.action !== action)
      throw new Error('Замеры изменились. Проверьте участок ещё раз.')
  }
  function metroChoice({ issue, metroRoute }: QualityProposal): CorrectionChoice {
    const item = metro?.get(issue.startedAt)
    const route = item?.routes.find(r => r.key === metroRoute?.key)
    const gap = issues.find(i => i.kind === 'pause' && i.startedAt === issue.startedAt
      && i.endedAt === issue.endedAt && i.sessionId === issue.sessionId)

    if (!route || item?.saved || item?.readOnly || !gap)
      throw new Error('Пауза изменилась. Проверьте маршрут ещё раз.')

    return {
      activity: 'metro',
      sessionId: issue.sessionId,
      startedAt: issue.startedAt,
      endedAt: issue.endedAt,
      metroRoute: route,
    }
  }
  function exclusionChoices(issue: TrackQualityIssue, timestamps: number[]) {
    const { sessionId, startedAt, endedAt } = issue
    const interval = points.filter(p => p.sessionId === sessionId && p.tsUtc >= startedAt && p.tsUtc <= endedAt)

    if (!timestamps.length || timestamps.length >= interval.length || timestamps.some(ts => ts < startedAt || ts > endedAt))
      throw new Error('Проверьте участок ещё раз. Предложенные точки изменились.')

    return timestamps.map(ts => qualityChoice({ ...issue, startedAt: ts, endedAt: ts, points: 1 }, 'exclude-manual'))
  }
  function suggestedActivityChoice(issue: TrackQualityIssue, activity: CorrectionChoice['activity']): CorrectionChoice {
    const { sessionId, startedAt, endedAt } = issue

    if (corrections?.some(c => c.sessionId === sessionId && c.startedAt <= endedAt && c.endedAt >= startedAt
      && (c.geometryAction || c.activity !== activity || (c.metroRoute && c.startedAt < endedAt && c.endedAt > startedAt)))) {
      throw new Error('На участке уже есть ручная правка. Проверьте его ещё раз.')
    }

    return {
      sessionId,
      startedAt,
      endedAt,
      point: startedAt === endedAt,
      activity,
    }
  }
  function choicesFromProposal(proposal: QualityProposal): CorrectionChoice[] {
    if (proposal.metroRoute)
      return [metroChoice(proposal)]

    const { issue, action, suggestedActivity, excludedTimestamps } = proposal
    const choices: CorrectionChoice[] = []

    if (action === 'exclude-manual')
      choices.push(...exclusionChoices(issue, excludedTimestamps ?? []))
    else if (action)
      choices.push(qualityChoice(issue, action))

    if (suggestedActivity && suggestedActivity !== 'unknown')
      choices.push(suggestedActivityChoice(issue, suggestedActivity))

    return choices
  }

  const choices = proposals.flatMap(choicesFromProposal)
  const first = proposals[0]?.issue
  const journey = first && metro?.get(first.startedAt)?.journey
  const entireJourney = journey && journey.legs.length === proposals.length && journey.legs.every(({ issue, route }, i) =>
    proposals[i].issue.startedAt === issue.startedAt && proposals[i].metroRoute?.key === route.key)

  return {
    choices,
    focus: entireJourney ? { ...first, endedAt: journey.legs.at(-1)!.issue.endedAt } : first,
  }
}
