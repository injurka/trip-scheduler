import type {
  ActivityCorrection,
  ActivityType,
  MetroReview,
  MetroRoute,
  ReviewFinding,
  ReviewFix,
  TrackGeometryAction,
  TrackQualityIssue,
} from '@limiteddissolve/track-processing'
import { inspectTrackGeometry, maxReviewDurationMs } from '@limiteddissolve/track-processing'
import { ACTIVITY_LABELS } from '../models/types'

export interface QualityAnalysis {
  insufficient?: boolean
  metroRouteKey?: string
  action: TrackGeometryAction | null
  reason: string
  affectedFixes: number
  excludedTimestamps?: number[]
  suggestedActivity?: ActivityType | null
}
export interface QualityProposal {
  metroRoute?: MetroRoute
  issue: TrackQualityIssue
  action?: TrackGeometryAction | null
  excludedTimestamps?: number[]
  suggestedActivity?: ActivityType | null
}
type BadgeVariant = 'is-applied' | 'is-clean' | 'is-ready' | 'is-live'
export interface EnrichedIssueItem {
  legs?: EnrichedIssueItem[]
  issue: TrackQualityIssue
  category: 'glitch' | 'activity' | 'gap' | 'metro' | 'bridge'
  metro?: MetroReview
  correction?: ActivityCorrection
  pendingSync: boolean
  recordingNow: boolean
  tooLong: boolean
  resolved: boolean
  autoAction?: TrackGeometryAction
  suggestion?: QualityAnalysis
  effectiveProposal?: QualityProposal
  metaDetail: string
  badge?: string
  badgeClass?: BadgeVariant
  title: string
  subtitle: string
}
interface SubtitleContext {
  hasGeomCorrection: boolean
  hasAnyCorrection: boolean
  pendingSync: boolean
  recordingNow: boolean
  tooLong: boolean
  suggestion?: QualityAnalysis
  autoAction?: TrackGeometryAction
  isUnknownActivityIssue: boolean
}

const actionLabels: Record<TrackGeometryAction, string> = {
  'exclude-spike': 'Убрать скачок GPS',
  'collapse-drift': 'Сгладить дрейф на остановке',
  'smooth-drift': 'Выровнять зигзаг маршрута',
  'exclude-manual': 'Исключить точки-выбросы',
}
const autoActionTitles: Record<TrackGeometryAction, string> = {
  'exclude-spike': 'Скачок GPS в сторону',
  'collapse-drift': 'Ложный разброс на стоянке',
  'smooth-drift': 'Зигзаг при слабом сигнале',
  'exclude-manual': 'Точки-выбросы GPS',
}
function gapDescription(issue: TrackQualityIssue, gapDist: number | undefined, durText: string) {
  return issue.positionJump
    ? 'Смещение слишком велико для этой скорости. Обе части трека сохранены, расстояние между ними исключено.'
    : gapDist !== undefined
      ? `Смещение ${formatMeters(gapDist)} за ${durText} без промежуточных точек — путь между замерами неизвестен.`
      : `Пауза ${durText} без промежуточных точек — путь между замерами неизвестен.`
}
function gapItem(issue: TrackQualityIssue, gapDist?: number): EnrichedIssueItem {
  const durText = duration(issue.endedAt - issue.startedAt)
  const metaDetail = gapDist !== undefined ? `${durText} · ${formatMeters(gapDist)}` : durText

  return {
    issue,
    category: 'gap',
    pendingSync: false,
    recordingNow: false,
    tooLong: false,
    resolved: false,
    metaDetail,
    title: issue.positionJump ? 'Резкая смена координат' : 'Пауза в записи',
    subtitle: gapDescription(issue, gapDist, durText),
  }
}
function metroDescription(metro: MetroReview, recordingNow: boolean, suggestion?: QualityAnalysis) {
  if (metro.saved || metro.readOnly)
    return 'Путь восстановлен по схеме. Пауза GPS и исходные точки сохранены.'

  if (recordingNow)
    return 'Участок ещё записывается.'

  if (suggestion)
    return suggestion.reason

  return metro.routes.length > 1
    ? 'Подходят несколько маршрутов. Выберите свой для предпросмотра.'
    : 'Замеры рядом со станциями. Время в пути подходит для метро.'
}
function metroProposal(issue: TrackQualityIssue, metro: MetroReview, suggestion?: QualityAnalysis) {
  const route = metro.routes[0]

  if (!metro.supported || metro.routes.length !== 1 || route.lines.length !== 1)
    return

  if (suggestion && suggestion.metroRouteKey !== route.key)
    return

  return { issue, metroRoute: route }
}
function metroItem(
  issue: TrackQualityIssue,
  metro: MetroReview,
  recordingNow: boolean,
  suggestion?: QualityAnalysis,
): EnrichedIssueItem {
  const saved = Boolean(metro.saved || metro.readOnly)
  const effectiveProposal = saved || recordingNow ? undefined : metroProposal(issue, metro, suggestion)
  const badge = resolveBadge({
    hasCorrection: saved,
    recordingNow,
    pendingSync: false,
    effectiveProposal,
    suggestion: suggestion?.insufficient ? suggestion : undefined,
  })

  return {
    ...badge,
    issue,
    category: 'metro',
    metro,
    effectiveProposal,
    recordingNow,
    pendingSync: false,
    tooLong: false,
    resolved: saved,
    correction: metro.saved,
    suggestion,
    title: saved ? 'Метро · расчётный путь' : 'Возможная поездка в метро',
    subtitle: metroDescription(metro, recordingNow, suggestion),
    metaDetail: duration(issue.endedAt - issue.startedAt),
    badge: saved ? 'Восстановлено' : badge.badge,
  }
}
function describeGlitchTitle(isUnknownActivityIssue: boolean, autoAction?: TrackGeometryAction): string {
  if (isUnknownActivityIssue)
    return 'Неясен тип транспорта'

  if (autoAction)
    return autoActionTitles[autoAction]

  return 'Спорный участок GPS'
}
function describeBlockedSubtitle(options: SubtitleContext): string | undefined {
  if (options.hasGeomCorrection || options.hasAnyCorrection)
    return 'Правка для этого участка применена.'

  if (options.pendingSync)
    return 'Дождитесь синхронизации точек с сервером для проверки участка.'

  if (options.recordingNow)
    return 'Участок ещё записывается в реальном времени — проверка станет доступна через пару минут.'

  if (options.tooLong)
    return 'Участок длиннее 5 минут — при необходимости поправьте его вручную в редакторе движения.'

  return undefined
}
function describeAutoActionSubtitle(autoAction: TrackGeometryAction): string {
  if (autoAction === 'exclude-spike')
    return 'Резкий выброс координат в сторону между точными замерами.'

  if (autoAction === 'collapse-drift')
    return 'Хаотичный разброс точек во время остановки при слабом сигнале.'

  return 'Точки со сниженной точностью отклоняются от линии движения.'
}
function describeGlitchSubtitle(options: SubtitleContext): string {
  const blockedText = describeBlockedSubtitle(options)

  if (blockedText)
    return blockedText

  if (options.suggestion)
    return options.suggestion.reason

  if (options.autoAction)
    return describeAutoActionSubtitle(options.autoAction)

  return options.isUnknownActivityIssue
    ? 'По скорости и соседним участкам можно попробовать уточнить транспорт.'
    : 'Низкая точность GPS могла исказить линию маршрута.'
}
function resolveBadge(options: {
  hasCorrection: boolean
  suggestion?: QualityAnalysis
  effectiveProposal?: QualityProposal
  pendingSync: boolean
  recordingNow: boolean
}): { badge?: string, badgeClass?: BadgeVariant } {
  if (options.hasCorrection)
    return { badge: 'Исправлено', badgeClass: 'is-applied' }

  if (options.pendingSync)
    return { badge: 'Синхронизация…', badgeClass: 'is-live' }

  if (options.recordingNow)
    return { badge: 'Идёт запись…', badgeClass: 'is-live' }

  if (options.effectiveProposal)
    return { badge: 'Есть правка', badgeClass: 'is-ready' }

  if (options.suggestion?.insufficient)
    return { badge: 'Мало данных', badgeClass: 'is-live' }

  if (options.suggestion)
    return { badge: 'В норме', badgeClass: 'is-clean' }

  return {}
}
function maxIssueAccuracy(context: ReviewFix[], issue: TrackQualityIssue): number | undefined {
  let maxAcc = 0

  for (const p of context) {
    if (p.tsUtc >= issue.startedAt && p.tsUtc <= issue.endedAt)
      maxAcc = Math.max(maxAcc, Math.round(p.accuracy ?? 0))
  }

  return maxAcc > 0 ? maxAcc : undefined
}
function formatGlitchMeta(pointsCount: number, maxAcc?: number): string {
  const parts: string[] = []

  if (pointsCount > 0)
    parts.push(`${pointsCount} точ.`)

  if (maxAcc)
    parts.push(`±${maxAcc} м`)

  return parts.join(' · ')
}
function isIssueBlocked(pendingSync: boolean, recordingNow: boolean, tooLong: boolean): boolean {
  return pendingSync || recordingNow || tooLong
}
function computeIssueResolved(savedCorr: ActivityCorrection | undefined, suggestion: QualityAnalysis | undefined, effectiveProposal: QualityProposal | undefined): boolean {
  if (savedCorr)
    return true

  return Boolean(suggestion && !suggestion.insufficient && !effectiveProposal)
}
function signalItem(finding: Extract<ReviewFinding, { category: 'glitch' | 'activity' }>, recordingNow: boolean, suggestion?: QualityAnalysis): EnrichedIssueItem {
  const { issue, context, correction: savedCorr } = finding
  const isUnknownActivityIssue = finding.category === 'activity'
  const pendingSync = context.some(p => p.localPending)
  const tooLong = issue.endedAt - issue.startedAt > maxReviewDurationMs
  const blocked = isIssueBlocked(pendingSync, recordingNow, tooLong)
  const geomCorrection = savedCorr?.geometryAction
  const autoAction = !blocked && context.length && !isUnknownActivityIssue
    ? inspectTrackGeometry(context, issue.startedAt, issue.endedAt)?.action
    : undefined
  const effectiveProposal = blocked
    ? undefined
    : buildEffectiveProposal(
        issue,
        autoAction,
        suggestion,
        Boolean(savedCorr),
      )
  const resolved = computeIssueResolved(savedCorr, suggestion, effectiveProposal)
  const maxAcc = maxIssueAccuracy(context, issue)
  const badgeInfo = resolveBadge({
    hasCorrection: Boolean(savedCorr),
    suggestion,
    effectiveProposal,
    pendingSync,
    recordingNow,
  })

  return {
    issue,
    category: isUnknownActivityIssue ? 'activity' : 'glitch',
    correction: savedCorr,
    pendingSync,
    recordingNow,
    tooLong,
    resolved,
    autoAction,
    suggestion,
    effectiveProposal,
    metaDetail: formatGlitchMeta(issue.points, maxAcc),
    ...badgeInfo,
    title: describeGlitchTitle(isUnknownActivityIssue, autoAction),
    subtitle: describeGlitchSubtitle({
      hasGeomCorrection: Boolean(geomCorrection),
      hasAnyCorrection: Boolean(savedCorr),
      pendingSync,
      recordingNow,
      tooLong,
      suggestion,
      autoAction,
      isUnknownActivityIssue,
    }),
  }
}
function compareEnrichedIssues(a: EnrichedIssueItem, b: EnrichedIssueItem): number {
  const rank = (item: EnrichedIssueItem) => item.effectiveProposal ? 3 : !item.resolved && item.category !== 'gap' ? 2 : 1

  return rank(b) - rank(a)
    || a.issue.startedAt - b.issue.startedAt
}
export function proposalWeight(proposal: QualityProposal): number {
  const geomWeight = proposal.action === 'exclude-manual'
    ? (proposal.excludedTimestamps?.length ?? 0)
    : proposal.action ? 1 : 0

  return geomWeight + (proposal.suggestedActivity || proposal.metroRoute ? 1 : 0)
}
function normalizeSuggestedActivity(activity?: ActivityType | null): ActivityType | undefined {
  return activity && activity !== 'unknown' ? activity : undefined
}
function normalizeSuggestionAction(suggestion: QualityAnalysis): TrackGeometryAction | null {
  if (suggestion.action === 'exclude-manual')
    return suggestion.excludedTimestamps?.length ? 'exclude-manual' : null

  return suggestion.action
}
function buildSuggestionProposal(issue: TrackQualityIssue, suggestion: QualityAnalysis): QualityProposal | undefined {
  const action = normalizeSuggestionAction(suggestion)
  const suggestedActivity = normalizeSuggestedActivity(suggestion.suggestedActivity)

  if (!action && !suggestedActivity)
    return undefined

  return {
    issue,
    action,
    excludedTimestamps: action === 'exclude-manual' ? suggestion.excludedTimestamps : undefined,
    suggestedActivity,
  }
}
function buildEffectiveProposal(
  issue: TrackQualityIssue,
  autoAction: TrackGeometryAction | undefined,
  suggestion: QualityAnalysis | undefined,
  hasSavedCorrection: boolean,
): QualityProposal | undefined {
  if (hasSavedCorrection)
    return undefined

  if (suggestion)
    return buildSuggestionProposal(issue, suggestion)

  return autoAction ? { issue, action: autoAction } : undefined
}
export function formatProposalSummary(proposal: QualityProposal): string {
  const parts: string[] = []

  if (proposal.action === 'exclude-manual' && proposal.excludedTimestamps?.length) {
    parts.push(`Исключить выбросы (${proposal.excludedTimestamps.length} точ.)`)
  }
  else if (proposal.action) {
    parts.push(actionLabels[proposal.action])
  }

  if (proposal.suggestedActivity && proposal.suggestedActivity !== 'unknown') {
    parts.push(`Транспорт: ${ACTIVITY_LABELS[proposal.suggestedActivity] ?? proposal.suggestedActivity}`)
  }

  return parts.join(' · ')
}
export function issueKey(issue: TrackQualityIssue) {
  return `${issue.sessionId}:${issue.kind}:${issue.startedAt}:${issue.endedAt}`
}
export function formatMeters(m: number) {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} км` : `${m} м`
}
export function duration(ms: number) {
  if (ms <= 0)
    return '0 с'

  const mins = Math.round(ms / 60000)

  return mins > 0 ? `${mins} мин` : `${Math.max(1, Math.round(ms / 1000))} с`
}
export function time(ts: number, timeZone?: string) {
  return new Date(ts).toLocaleTimeString('ru-RU', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}
export function timeRange(issue: TrackQualityIssue, timeZone?: string) {
  return issue.startedAt === issue.endedAt
    ? time(issue.startedAt, timeZone)
    : `${time(issue.startedAt, timeZone)}–${time(issue.endedAt, timeZone)}`
}

function reviewItem(finding: ReviewFinding, recordingNow: boolean, suggestion?: QualityAnalysis): EnrichedIssueItem {
  const { issue } = finding

  if (finding.category === 'gap')
    return gapItem(issue, finding.displacementM)

  if (finding.category === 'metro') {
    return metroItem(
      issue,
      finding.metro,
      recordingNow,
      suggestion,
    )
  }

  if (finding.category !== 'bridge')
    return signalItem(finding, recordingNow, suggestion)

  const { activity, previous } = finding.bridge
  const label = ACTIVITY_LABELS[activity]

  return {
    category: 'bridge',
    issue,
    effectiveProposal: recordingNow ? undefined : { issue, suggestedActivity: activity },
    pendingSync: false,
    recordingNow,
    tooLong: false,
    resolved: false,
    metaDetail: duration(issue.endedAt - issue.startedAt),
    title: `${label} → ${ACTIVITY_LABELS[previous]} → ${label}`,
    subtitle: recordingNow ? 'Дождитесь окончания записи участка.' : 'Короткая смена транспорта. Направление и скорость согласуются с соседними участками.',
    badge: recordingNow ? 'Идёт запись…' : 'Проверить',
    badgeClass: recordingNow ? 'is-live' : 'is-ready',
  }
}

/** The group is presentation only. Keep individual issues for server validation and alternatives. */
export function buildReviewItems(findings: ReviewFinding[], cutoff: number, results: Record<string, QualityAnalysis>) {
  const singles = findings.map(f => reviewItem(f, cutoff > 0 && f.issue.endedAt >= cutoff, results[issueKey(f.issue)]))
  const byTime = new Map(singles.filter(i => i.metro).map(item => [item.issue.startedAt, item]))
  const list: EnrichedIssueItem[] = []

  for (const item of singles) {
    const journey = item.metro?.journey

    if (!journey) {
      list.push(item)
      continue
    }

    if (journey.legs[0].issue.startedAt !== item.issue.startedAt)
      continue

    const legs = journey.legs.map(l => byTime.get(l.issue.startedAt)!)
    const end = legs.at(-1)!.issue.endedAt
    const live = legs.some(leg => leg.recordingNow)
    list.push({
      ...item,
      issue: { ...item.issue, endedAt: end },
      legs,
      recordingNow: live,
      effectiveProposal: undefined,
      metaDetail: duration(end - item.issue.startedAt),
      title: item.resolved ? 'Поездка в метро' : 'Возможная поездка в метро',
      subtitle: 'Одна линия и направление. Между паузами GPS появлялся возле промежуточных станций.',
      badge: item.resolved ? 'Восстановлено' : live ? 'Идёт запись…' : undefined,
    })
  }

  return list.sort(compareEnrichedIssues)
}
