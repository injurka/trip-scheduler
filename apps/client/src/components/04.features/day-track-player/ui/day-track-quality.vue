<script setup lang="ts">
import type { ActivityCorrection, MetroReview, recordingQuality, TrackGeometryAction, TrackQualityIssue } from '@limiteddissolve/track-processing'
import type { EnrichedIssueItem, QualityAnalysis, QualityProposal } from '../lib/track-review-items'
import type { DayPoint } from '../models/types'
import { Icon } from '@iconify/vue'
import { trackGeometryContextMs, trackReviewFindings } from '@limiteddissolve/track-processing'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDisclosure } from '~/components/01.kit/kit-disclosure'
import { KitViewSwitcher } from '~/components/01.kit/kit-view-switcher'
import { buildReviewItems, duration, formatProposalSummary, issueKey, proposalWeight, time, timeRange } from '../lib/track-review-items'
import MetroJourneyCard from './metro-journey-card.vue'

type IssueFilter = 'todo' | 'done' | 'gaps'
interface Props {
  quality: ReturnType<typeof recordingQuality>
  summaryOnly?: boolean
  focusFirst?: boolean
  rawPoints?: DayPoint[]
  timeZone?: string
  corrections?: ActivityCorrection[]
  metroReviews?: Map<number, MetroReview>
  metroLoading?: boolean
  retryMetro?: () => Promise<void>
  removeJourney?: (ids: string[]) => Promise<void>
  removeRoute?: (id: string) => Promise<void>
  isLiveDay?: boolean
  draftCount?: number
  analyze?: (issue: TrackQualityIssue) => Promise<QualityAnalysis>
  preview?: (issue: TrackQualityIssue, action: TrackGeometryAction) => Promise<void>
  previewBatch?: (proposals: QualityProposal[]) => Promise<void>
  batchCapacity?: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ seek: [issue: TrackQualityIssue], removed: [], focus: [issue: TrackQualityIssue], review: [] }>()
const results = defineModel<Record<string, QualityAnalysis>>('results', { default: () => ({}) })

const liveRecordingRecentWindowMs = 5 * 60_000
const issueLimit = ref(30)
const selectedFilter = ref<IssueFilter>('todo')
const selectedIssue = shallowRef<TrackQualityIssue>()
const busy = ref(false)
let reviewVersion = 0
const batchAiProgress = ref<{ done: number, total: number } | null>(null)
const batchAiSummary = ref('')
const analysisError = ref('')
const batchError = ref('')

const liveRecordingCutoffTs = computed(() => {
  if (!props.isLiveDay || !props.rawPoints?.length)
    return 0

  let latestTs = 0

  for (const p of props.rawPoints) {
    if (p.tsUtc > latestTs)
      latestTs = p.tsUtc
  }

  if (Date.now() - latestTs > liveRecordingRecentWindowMs)
    return 0

  return latestTs - trackGeometryContextMs
})
const findings = computed(() => trackReviewFindings(
  props.rawPoints ?? [],
  props.quality.issues,
  props.corrections,
  props.metroReviews,
))
const enrichedIssues = computed(() => buildReviewItems(findings.value, liveRecordingCutoffTs.value, results.value))
const hasPositionJump = computed(() => props.quality.issues.some(i => i.positionJump))
const unresolvedItems = computed(() =>
  enrichedIssues.value.filter(item => item.category !== 'gap' && !item.resolved))
const resolvedItems = computed(() =>
  enrichedIssues.value.filter(item => item.category !== 'gap' && item.resolved))
const gapItems = computed(() =>
  enrichedIssues.value.filter(item => item.category === 'gap'))
const readyProposals = computed<QualityProposal[]>(() => {
  const cap = Math.max(0, props.batchCapacity ?? 200)
  const list: QualityProposal[] = []
  let used = 0

  for (const item of unresolvedItems.value) {
    const proposal = item.effectiveProposal
    const weight = proposal ? proposalWeight(proposal) : 0

    if (proposal && weight > 0 && used + weight <= cap) {
      list.push(proposal)
      used += weight
    }
  }

  return list
})
const aiEligibleItems = computed(() =>
  unresolvedItems.value.flatMap(item => item.legs
    ? item.legs.filter(leg => leg.metro?.arrivalConfirmation && !item.recordingNow)
    : [item]).filter(canItemUseAi))
const filters = computed(() => ([
  { id: 'todo' as const, label: 'К проверке', count: unresolvedItems.value.length },
  { id: 'done' as const, label: 'Проверено', count: resolvedItems.value.length },
  { id: 'gaps' as const, label: 'Паузы', count: gapItems.value.length },
]).filter(tab => tab.count > 0))
const activeFilter = computed<IssueFilter>(() => {
  if (filters.value.some(f => f.id === selectedFilter.value))
    return selectedFilter.value

  return filters.value[0]?.id ?? 'todo'
})
const sections = computed(() => filters.value.map(({ id, label, count }) => ({ id, label: `${label} · ${count}` })))
const filteredIssues = computed(() => {
  if (activeFilter.value === 'done')
    return resolvedItems.value

  if (activeFilter.value === 'gaps')
    return gapItems.value

  return unresolvedItems.value
})
const visibleIssues = computed(() => filteredIssues.value.slice(0, issueLimit.value))
const showActionBar = computed(() =>
  Boolean(batchAiProgress.value
    || batchAiSummary.value
    || batchError.value
    || (activeFilter.value === 'todo' && ((props.analyze && aiEligibleItems.value.length) || (props.previewBatch && readyProposals.value.length)))))

watch([() => props.rawPoints, () => props.corrections], invalidateReview, { flush: 'sync' })
watch(activeFilter, () => {
  issueLimit.value = 30
})
watch(enrichedIssues, () => {
  selectedIssue.value = undefined
  analysisError.value = ''
  batchError.value = ''
})

function invalidateReview() {
  reviewVersion++
}
async function undoMetro(item: EnrichedIssueItem) {
  if (!item.correction || !props.removeRoute || busy.value)
    return

  busy.value = true

  try {
    if (item.legs && props.removeJourney)
      await props.removeJourney(item.legs.map(leg => leg.correction!.id))
    else
      await props.removeRoute(item.correction.id)

    emit('removed')
  }
  catch (error) {
    batchError.value = error instanceof Error ? error.message : 'Не удалось отменить маршрут.'
  }
  finally { busy.value = false }
}
function canItemUseAi(item: EnrichedIssueItem): boolean {
  return !item.legs && item.category !== 'gap' && item.category !== 'bridge'
    && !item.resolved
    && !item.pendingSync
    && !item.recordingNow
    && !item.tooLong
    && !results.value[issueKey(item.issue)]
}
function hasRowAction(item: EnrichedIssueItem): boolean {
  if (item.effectiveProposal && (props.preview || props.previewBatch))
    return true

  return Boolean(props.analyze && canItemUseAi(item))
}
async function analyzeSingleIssue(item: EnrichedIssueItem) {
  if (!props.analyze || busy.value || !canItemUseAi(item))
    return

  selectedIssue.value = item.issue
  analysisError.value = ''
  batchAiSummary.value = ''
  busy.value = true

  const version = reviewVersion

  try {
    const result = await props.analyze(item.issue)

    if (version !== reviewVersion)
      return

    results.value = { ...results.value, [issueKey(item.issue)]: result }
  }
  catch (error) {
    analysisError.value = error instanceof Error ? error.message : 'Не удалось проверить участок с ИИ.'
  }
  finally {
    busy.value = false
  }
}
async function analyzeTargetsBatch(targets: EnrichedIssueItem[], version: number): Promise<number> {
  const nextResults = { ...results.value }
  let failed = 0

  for (const item of targets) {
    if (version !== reviewVersion)
      break

    try {
      nextResults[issueKey(item.issue)] = await props.analyze!(item.issue)

      if (version !== reviewVersion)
        break

      results.value = { ...nextResults }
    }
    catch (err) {
      failed++

      if (targets.length === 1)
        throw err
    }
    finally {
      if (batchAiProgress.value)
        batchAiProgress.value = { done: batchAiProgress.value.done + 1, total: targets.length }
    }
  }

  return failed
}
async function finishSmartAiNormalization(failed: number, total: number) {
  if (failed > 0) {
    batchError.value = failed === total
      ? 'Не удалось выполнить проверку ИИ. Попробуйте позже.'
      : `Проверено ${total - failed} из ${total}. Можно повторить проверку оставшихся участков.`

    return
  }

  if (readyProposals.value.length > 0 && props.previewBatch) {
    await applyProposalsPreview(readyProposals.value)

    return
  }

  batchAiSummary.value = unresolvedItems.value.length
    ? `Проверка завершена. Осталось проверить участков: ${unresolvedItems.value.length}.`
    : 'Проверка завершена. Правки не нужны.'
}
async function runSmartAiNormalization() {
  if (!props.analyze || busy.value)
    return

  const targets = aiEligibleItems.value.slice(0, 12)

  if (!targets.length) {
    if (readyProposals.value.length && props.previewBatch)
      await applyProposalsPreview(readyProposals.value)

    return
  }

  busy.value = true
  batchError.value = ''
  analysisError.value = ''
  batchAiSummary.value = ''
  batchAiProgress.value = { done: 0, total: targets.length }

  try {
    const version = reviewVersion
    const failed = await analyzeTargetsBatch(targets, version)

    if (version !== reviewVersion)
      return

    batchAiProgress.value = null
    busy.value = false
    await finishSmartAiNormalization(failed, targets.length)
  }
  catch (error) {
    batchError.value = error instanceof Error ? error.message : 'Не удалось выполнить проверку с ИИ.'
  }
  finally {
    batchAiProgress.value = null
    busy.value = false
  }
}
async function applyProposalsPreview(proposals: QualityProposal[]) {
  if (!props.previewBatch || !proposals.length || busy.value)
    return

  if (proposals.reduce((sum, p) => sum + proposalWeight(p), 0) > (props.batchCapacity ?? 200)) {
    batchError.value = 'В пакете не хватает места. Сначала примените текущие правки.'

    return
  }

  busy.value = true
  batchError.value = ''

  try {
    await props.previewBatch(proposals)
  }
  catch (error) {
    batchError.value = error instanceof Error ? error.message : 'Не удалось подготовить правки.'
  }
  finally {
    busy.value = false
  }
}
async function runDirectActionPreview(issue: TrackQualityIssue, action: TrackGeometryAction) {
  if (!props.preview)
    return

  selectedIssue.value = issue
  busy.value = true
  analysisError.value = ''

  try {
    await props.preview(issue, action)
  }
  catch (error) {
    analysisError.value = error instanceof Error ? error.message : 'Не удалось подготовить правку.'
  }
  finally {
    busy.value = false
  }
}
async function applySingleItemPreview(item: EnrichedIssueItem) {
  const proposal = item.effectiveProposal

  if (!proposal || busy.value)
    return

  const needsBatch = proposal.action === 'exclude-manual' || Boolean(proposal.suggestedActivity)

  if (props.previewBatch && needsBatch) {
    await applyProposalsPreview([proposal])

    return
  }

  if (props.preview && proposal.action) {
    await runDirectActionPreview(item.issue, proposal.action)

    return
  }

  if (props.previewBatch)
    await applyProposalsPreview([proposal])
}

export type { QualityAnalysis, QualityProposal } from '../lib/track-review-items'

onMounted(() => {
  if (!props.focusFirst)
    return

  const first = unresolvedItems.value[0] ?? gapItems.value[0]

  if (first) {
    selectedFilter.value = first.category === 'gap' ? 'gaps' : 'todo'
    emit('focus', first.issue)
  }
})
onBeforeUnmount(invalidateReview)
</script>

<template>
  <section v-if="summaryOnly" class="track-quality">
    <dl>
      <div>
        <dt>{{ hasPositionJump ? 'Паузы и скачки' : 'Паузы в записи' }}</dt>
        <dd>
          {{ quality.gapCount }} · {{ duration(quality.gapDurationMs) }} ·
          {{ quality.gapPercent.toFixed(1) }}%
        </dd>
      </div>
      <div>
        <dt>Неточные точки GPS</dt>
        <dd>
          {{ quality.inaccuratePoints }} ·
          {{ duration(quality.inaccurateDurationMs) }} ·
          {{ quality.inaccuratePercent.toFixed(1) }}%
        </dd>
      </div>
      <div v-if="quality.unknownAccuracyPoints > 0">
        <dt>Без данных о точности</dt>
        <dd>{{ quality.unknownAccuracyPoints }} точек</dd>
      </div>
      <div>
        <dt>Сохранённые правки</dt>
        <dd>{{ quality.manualCorrections }}</dd>
      </div>
    </dl>
    <p v-if="quality.gapCount || hasPositionJump">
      <template v-if="quality.gapCount">
        Пауза между замерами учтена отдельно, потеря GPS не подтверждена.
      </template>
      <template v-if="hasPositionJump">
        Резкие скачки координат исключены из дистанции.
      </template>
    </p>

    <p v-if="metroLoading" role="status">
      Сверяем паузы со станциями метро…
    </p>
    <KitBtn
      v-else-if="retryMetro"
      size="xs"
      variant="text"
      @click="retryMetro()"
    >
      Повторить загрузку схем метро
    </KitBtn>
    <KitBtn
      v-if="unresolvedItems.length"
      size="sm"
      variant="tonal"
      color="primary"
      class="quality-full-btn"
      @click="emit('review')"
    >
      Проверить участки · {{ unresolvedItems.length }}
    </KitBtn>
    <div v-else-if="(draftCount ?? 0) > 0" class="quality-summary-banner is-draft">
      <span>Правки на предпросмотре ({{ draftCount }}) — нажмите «Применить» внизу карты.</span>
      <KitBtn size="xs" variant="text" @click="emit('review')">
        Список участков
      </KitBtn>
    </div>
    <div v-else-if="enrichedIssues.length" class="quality-summary-banner is-clean">
      <span v-if="!retryMetro && !metroLoading">Спорных участков, требующих правки, нет.</span>
      <KitBtn size="xs" variant="text" @click="emit('review')">
        Журнал · {{ enrichedIssues.length }}
      </KitBtn>
    </div>
    <p v-else-if="!retryMetro && !metroLoading" class="quality-clean-note">
      {{ quality.gapCount ? 'Нет участков, требующих правки.' : 'Спорных участков не найдено.' }}
    </p>

    <slot />
  </section>

  <section v-else class="track-quality">
    <KitViewSwitcher
      v-if="filters.length > 1"
      class="quality-sections"
      aria-label="Разделы участков"
      :items="sections"
      :model-value="activeFilter"
      full-width
      @update:model-value="selectedFilter = $event"
    />
    <p v-if="metroLoading" role="status">
      Сверяем паузы со станциями метро…
    </p>
    <div v-else-if="retryMetro" role="status">
      Не удалось сверить паузы со схемами метро.
      <KitBtn size="xs" variant="text" @click="retryMetro()">
        Повторить загрузку
      </KitBtn>
    </div>
    <div v-if="showActionBar" class="quality-action-bar">
      <template v-if="batchAiProgress">
        <div class="progress-header" role="status" aria-live="polite">
          <span class="progress-title">
            <span class="inline-spinner" aria-hidden="true" />
            ИИ проверяет спорные участки…
          </span>
          <span class="progress-counter">{{ batchAiProgress.done }} / {{ batchAiProgress.total }}</span>
        </div>
        <progress
          class="quality-progress"
          :value="batchAiProgress.done"
          :max="batchAiProgress.total"
        />
      </template>

      <template v-else-if="activeFilter === 'todo' && ((analyze && aiEligibleItems.length) || (previewBatch && readyProposals.length))">
        <KitDisclosure label="Общая проверка" compact>
          <div class="action-bar-buttons">
            <KitBtn
              v-if="analyze && aiEligibleItems.length"
              size="sm"
              color="primary"
              class="quality-full-btn"
              :disabled="busy"
              @click="runSmartAiNormalization"
            >
              <Icon icon="mdi:sparkles" />
              Проверить все с ИИ · {{ Math.min(12, aiEligibleItems.length) }}
            </KitBtn>

            <KitBtn
              v-if="previewBatch && readyProposals.length"
              size="sm"
              :variant="analyze && aiEligibleItems.length ? 'tonal' : 'solid'"
              color="primary"
              class="quality-full-btn"
              :disabled="busy"
              @click="applyProposalsPreview(readyProposals)"
            >
              <Icon icon="mdi:eye-check-outline" />
              Предпросмотр правок · {{ readyProposals.length }}
            </KitBtn>
          </div>
        </KitDisclosure>
      </template>

      <p v-if="batchAiSummary" class="quality-hero-status" role="status">
        {{ batchAiSummary }}
      </p>
      <p v-if="batchError" class="quality-error-text" role="alert">
        {{ batchError }}
      </p>
    </div>

    <div v-if="!enrichedIssues.length && !metroLoading && !retryMetro" class="quality-empty-state">
      <Icon icon="mdi:check-circle-outline" class="empty-icon" />
      <strong>Спорных участков не найдено</strong>
      <p v-if="quality.gapCount">
        В записи есть паузы. Путь между замерами неизвестен.
      </p>
    </div>

    <div v-else class="quality-issues">
      <article
        v-for="item in visibleIssues"
        :key="issueKey(item.issue)"
        class="quality-issue"
        :class="{ 'is-ready': Boolean(item.effectiveProposal), 'is-resolved': item.resolved }"
      >
        <div class="quality-issue-header">
          <button
            class="quality-issue-link"
            type="button"
            aria-label="Перейти к участку на карте"
            data-kit-tooltip
            @click="emit('seek', item.issue)"
          >
            <span class="quality-issue-meta">
              {{ timeRange(item.issue, timeZone) }}
              <template v-if="item.metaDetail"> · {{ item.metaDetail }}</template>
            </span>
            <strong class="quality-issue-title">{{ item.title }}</strong>
          </button>

          <div class="quality-issue-side">
            <span v-if="item.badge" class="quality-status-chip" :class="item.badgeClass">
              {{ item.badge }}
            </span>
            <button
              type="button"
              class="quality-seek-btn"
              data-kit-tooltip="Показать на карте"
              aria-label="Показать на карте"
              @click="emit('seek', item.issue)"
            >
              <Icon icon="mdi:crosshairs-gps" />
            </button>
          </div>
        </div>

        <p v-if="!item.metro || item.suggestion || item.recordingNow" class="quality-review-reason">
          {{ item.subtitle }}
        </p>

        <MetroJourneyCard
          v-if="item.metro"
          :item="item"
          :time-zone="timeZone"
          :busy="busy"
          :can-preview="Boolean(previewBatch)"
          :can-remove="Boolean(removeRoute)"
          :can-remove-journey="Boolean(removeJourney)"
          :can-analyze="Boolean(analyze)"
          :can-use-ai="canItemUseAi"
          @preview="applyProposalsPreview"
          @remove="undoMetro"
          @analyze="analyzeSingleIssue"
          @seek="emit('seek', $event)"
        />
        <div v-if="!item.metro && hasRowAction(item)" class="quality-row-actions">
          <KitBtn
            v-if="!item.metro && item.effectiveProposal && (preview || previewBatch)"
            size="xs"
            variant="tonal"
            color="primary"
            :disabled="busy"
            @click="applySingleItemPreview(item)"
          >
            <Icon icon="mdi:check" />
            {{ formatProposalSummary(item.effectiveProposal) }}
          </KitBtn>

          <KitBtn
            v-if="analyze && canItemUseAi(item)"
            variant="outlined"
            color="primary"
            size="xs"
            :disabled="busy"
            :aria-label="`Проверить с ИИ участок с ${time(item.issue.startedAt, timeZone)}`"
            @click="analyzeSingleIssue(item)"
          >
            <Icon icon="mdi:sparkles" />
            {{ selectedIssue === item.issue && busy && !batchAiProgress ? 'Проверяем…' : 'Проверить с ИИ' }}
          </KitBtn>
        </div>

        <p v-if="analysisError && (selectedIssue === item.issue || item.legs?.some(leg => leg.issue === selectedIssue))" class="quality-error-text" role="alert">
          {{ analysisError }}
        </p>
      </article>

      <KitBtn
        v-if="issueLimit < filteredIssues.length"
        variant="text"
        size="sm"
        class="quality-full-btn"
        @click="issueLimit += 30"
      >
        Показать ещё ({{ filteredIssues.length - issueLimit }})
      </KitBtn>
    </div>
  </section>
</template>

<style scoped lang="scss">
.track-quality {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  gap: 10px;
  font-size: 0.82rem;
}

p {
  margin: 0;
  color: var(--fg-secondary-color);
  line-height: 1.42;
}

dl {
  display: grid;
  gap: 7px;
  margin: 0;
}

dl > div {
  display: flex;
  justify-content: space-between;
  gap: 12px;
}

dt {
  color: var(--fg-secondary-color);
}

dd {
  margin: 0;
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
}

.quality-full-btn {
  width: 100%;
  justify-content: center;
}

.quality-clean-note {
  padding: 7px 10px;
  border-radius: var(--r-s);
  background: var(--bg-tertiary-color);
  color: var(--fg-secondary-color);
  font-size: 0.78rem;
}

.quality-summary-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: var(--r-s);
  font-size: 0.78rem;
  line-height: 1.35;

  &.is-clean {
    background: var(--bg-tertiary-color);
    color: var(--fg-secondary-color);
  }

  &.is-draft {
    background: color-mix(in srgb, var(--fg-accent-color) 10%, var(--bg-tertiary-color));
    color: var(--fg-primary-color);
  }
}

.quality-sections {
  min-width: 0;
  max-width: 100%;

  :deep(.kit-view-switcher-button) {
    padding-inline: 6px;
  }
}

.quality-action-bar {
  display: grid;
  min-width: 0;
  gap: var(--p-s);
}

.action-bar-buttons {
  padding-block: var(--p-s);
  display: grid;
  gap: 6px;
}

.progress-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 0.8rem;
  color: var(--fg-primary-color);
}

.progress-title {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-weight: 500;
}

.progress-counter {
  font-variant-numeric: tabular-nums;
  font-size: 0.76rem;
  color: var(--fg-secondary-color);
}

.quality-progress {
  width: 100%;
  height: 5px;
  border: 0;
  border-radius: var(--r-full);
  overflow: hidden;
  appearance: none;
  background: var(--border-secondary-color);

  &::-webkit-progress-bar {
    background: var(--border-secondary-color);
    border-radius: var(--r-full);
  }

  &::-webkit-progress-value {
    background: var(--fg-accent-color);
    border-radius: var(--r-full);
    transition: width 0.2s ease;
  }

  &::-moz-progress-bar {
    background: var(--fg-accent-color);
    border-radius: var(--r-full);
  }
}

.inline-spinner {
  display: inline-block;
  width: 13px;
  height: 13px;
  border: 2px solid var(--fg-accent-color);
  border-right-color: transparent;
  border-radius: 50%;
  flex-shrink: 0;
  animation: quality-spin 0.75s linear infinite;
}

@keyframes quality-spin {
  to {
    transform: rotate(360deg);
  }
}

.quality-hero-status {
  font-size: 0.78rem;
  color: var(--fg-success-color, #16a34a);
}

.quality-empty-state {
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 5px;
  padding: 22px 12px;

  .empty-icon {
    font-size: 1.85rem;
    color: var(--fg-success-color, #16a34a);
  }

  strong {
    color: var(--fg-primary-color);
    font-size: 0.9rem;
  }
}

.quality-issues {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}

.quality-issue {
  display: grid;
  gap: 6px;
  padding: 10px 12px;
  border-radius: var(--r-m);
  border: 1px solid var(--border-secondary-color);
  background: var(--bg-secondary-color);

  &.is-ready {
    border-color: color-mix(in srgb, var(--fg-accent-color) 40%, var(--border-secondary-color));
  }

  &.is-resolved {
    opacity: 0.88;
  }
}

.quality-issue-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.quality-issue-link {
  display: grid;
  gap: 2px;
  min-width: 0;
  padding: 0;
  text-align: left;
  background: none;
  border: 0;
  color: var(--fg-primary-color);
  font: inherit;
  cursor: pointer;

  &:hover .quality-issue-title {
    color: var(--fg-accent-color);
  }
}

.quality-issue-meta {
  color: var(--fg-secondary-color);
  font-size: 0.74rem;
  font-variant-numeric: tabular-nums;
}

.quality-issue-title {
  font-size: 0.85rem;
  font-weight: 600;
  line-height: 1.3;
}

.quality-issue-side {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.quality-seek-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-s);
  background: var(--bg-tertiary-color);
  color: var(--fg-secondary-color);
  cursor: pointer;
  font-size: 0.95rem;
  transition:
    color 0.15s ease,
    border-color 0.15s ease;

  &:hover {
    color: var(--fg-accent-color);
    border-color: var(--fg-accent-color);
  }
}

.quality-status-chip {
  padding: 2px 7px;
  border-radius: var(--r-full);
  font-size: 0.69rem;
  font-weight: 600;
  white-space: nowrap;

  &.is-applied,
  &.is-clean {
    background: var(--bg-success-color, rgb(22 163 74 / 12%));
    color: var(--fg-success-color, #16a34a);
  }

  &.is-ready {
    background: color-mix(in srgb, var(--fg-accent-color) 14%, transparent);
    color: var(--fg-accent-color);
  }

  &.is-live {
    background: var(--bg-tertiary-color);
    color: var(--fg-secondary-color);
    border: 1px solid var(--border-secondary-color);
  }
}

.quality-review-reason {
  font-size: 0.78rem;
}

.quality-row-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding-top: 2px;
}

.quality-error-text {
  font-size: 0.78rem;
  color: var(--fg-error-color, #c45148);
}
</style>
