<script setup lang="ts">
import type { ReleaseMetric } from '~/04.features/diagnostics/use-release-comparison'
import chevron from '@iconify-icons/mdi/chevron-down'
import off from '@iconify-icons/mdi/circle-off-outline'
import equal from '@iconify-icons/mdi/equal'
import info from '@iconify-icons/mdi/information-outline'
import swap from '@iconify-icons/mdi/swap-horizontal'
import down from '@iconify-icons/mdi/trending-down'
import up from '@iconify-icons/mdi/trending-up'
import { Icon } from '@iconify/vue'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { KitButton, KitDisclosure, KitSelect, vTooltip } from '~/02.kit'
import { useViewOption } from '~/03.domain/preferences/view-options'
import ReleaseMetrics from './release-metrics.vue'

interface Option { label: string, value: string }
const props = defineProps<{
  release: string
  base?: string
  options: Option[]
  baseOptions: Option[]
  metrics: ReleaseMetric[]
}>()
defineEmits<{ select: [version: string], compare: [version: string] }>()

const title = useTemplateRef('title')
const groups = [
  { tone: 'all', label: 'Все' },
  { tone: 'danger', label: 'Хуже', icon: up },
  { tone: 'improved', label: 'Лучше', icon: down },
  { tone: 'equal', label: 'Без изменений', icon: equal },
  { tone: 'missing', label: 'Без сравнения', icon: off },
] as const
const selectedFilter = useViewOption<ReleaseMetric['tone'] | 'all'>('filter', 'all', groups.map(group => group.tone))
const expanded = ref(false)
const filters = computed(() => groups.map(group => ({
  ...group,
  label: group.tone === 'equal' && props.metrics.some(row => row.withinTolerance) ? 'В допуске' : group.label,
  count: props.metrics.filter(row => group.tone === 'all' || row.tone === group.tone).length,
})))
const comparable = computed(() => props.metrics.filter(row => row.tone !== 'missing').length)
const empty = computed(() => props.metrics.filter(row => row.empty))
const hasReadings = computed(() => empty.value.length < props.metrics.length)
const filter = computed(() => {
  if (!props.base || !hasReadings.value)
    return 'all'
  return filters.value.find(item => item.tone === selectedFilter.value && item.count)?.tone ?? 'all'
})
const visible = computed(() => {
  if (filter.value !== 'all')
    return props.metrics.filter(row => row.tone === filter.value)
  const rows = props.metrics.filter(row => !row.empty)
  const order = groups.map(group => group.tone)
  rows.sort((a, b) => order.indexOf(a.tone) - order.indexOf(b.tone))
  return expanded.value ? [...rows, ...empty.value] : rows
})

watch([() => props.release, () => props.base], () => {
  expanded.value = false
})

defineExpose({
  focus() {
    title.value?.focus({ preventScroll: true })
    title.value?.scrollIntoView({ block: 'start' })
  },
})
</script>

<template>
  <section class="card sheet comparison" aria-labelledby="comparison-title">
    <div class="top">
      <div>
        <h2 id="comparison-title" ref="title" tabindex="-1">
          {{ base ? 'Сравнение версий' : 'Показатели версии' }}
        </h2>
        <p v-if="!hasReadings">
          За этот период есть события, но нет замеров показателей.
        </p>
        <p v-else-if="base" aria-live="polite">
          {{ comparable ? `Можно сравнить ${comparable} из ${metrics.length} показателей` : 'Нет показателей с замерами в обеих версиях' }}
        </p>
        <p v-else>
          В этом периоде одна версия. Расширьте период для сравнения.
        </p>
      </div>
      <div v-if="base" class="versions">
        <span class="key">Релиз</span>
        <KitSelect class="release-select" :model-value="release" label="Релиз" :options="options" @update:model-value="$emit('select', $event)" />
        <KitButton v-tooltip icon-only variant="ghost" aria-label="Поменять версии местами" @click="$emit('select', base)">
          <Icon :icon="swap" />
        </KitButton>
        <span class="key base">База</span>
        <KitSelect class="base-select" :model-value="base" label="Базовая версия" :options="baseOptions" @update:model-value="$emit('compare', $event)" />
      </div>
    </div>

    <div v-if="base && hasReadings" class="summary" role="group" aria-label="Фильтр по изменению">
      <button
        v-for="group in filters" :key="group.tone" type="button" :class="group.tone"
        :aria-pressed="filter === group.tone" :disabled="!group.count" @click="selectedFilter = group.tone"
      >
        <Icon v-if="'icon' in group" :icon="group.icon" aria-hidden="true" />
        {{ group.label }}
        <b>{{ group.count }}</b>
      </button>
    </div>
    <ReleaseMetrics v-if="visible.length" :release="release" :base="base" :metrics="visible" />
    <button v-if="filter === 'all' && empty.length" type="button" class="empty" :aria-expanded="expanded" @click="expanded = !expanded">
      <Icon :icon="chevron" aria-hidden="true" />
      <b>Без замеров · {{ empty.length }}</b>
      <span>{{ empty.map(row => row.title).join(', ') }}</span>
    </button>

    <div class="guide">
      <KitDisclosure label="Как читать показатели" :icon="info">
        <p v-if="base">
          Для всех показателей меньшее значение лучше. Верхняя полоска показывает релиз, нижняя — базу.
          У каждой строки своя шкала от нуля до большего значения в паре.
        </p>
        <p v-if="base">
          Из значения релиза вычитаем значение базы. Для долей разница указана в процентных пунктах.
          Изменение в процентах считаем относительно базы до округления. При нулевой базе процент не рассчитывается.
        </p>
        <p>
          В p95 укладываются 95% замеров, в p75 — 75%.
          CLS измеряет смещение элементов страницы и не имеет единиц. Прочерк означает, что данных для расчёта нет.
        </p>
      </KitDisclosure>
      <p v-if="visible.some(row => row.smallSample)" class="sample">
        <Icon :icon="info" aria-hidden="true" />
        При 1–19 замерах p95 равен максимуму, при 1–3 замерах это верно и для p75. Показатели с выборкой меньше 20 могут сильно меняться.
      </p>
    </div>
  </section>
</template>

<style scoped>
.comparison {
  --positive: var(--link);
  container-type: inline-size;
}
:global([data-theme=dark]) .comparison { --positive: var(--success); }
.top, .key, .summary { display: flex; align-items: center; }
.top { justify-content: space-between; gap: 14px; padding: 18px 20px; }
.top h2 { scroll-margin-top: 40px; }
.top p { margin-top: 3px; font-size: 12px; }
.versions {
  display: grid;
  grid-template-columns: auto minmax(110px, 185px) auto auto minmax(110px, 185px);
  align-items: center;
  gap: 9px;
  max-width: 60%;
}
.key { gap: 6px; font-size: 13px; font-weight: 540; }
.key::before { content: ''; width: 9px; height: 9px; border-radius: 50%; background: var(--accent); }
.base::before { background: var(--blue); }
.versions svg { font-size: 23px; }
.summary { gap: 6px; padding: 0 20px 16px; }
.summary button {
  --tone: var(--muted);
  gap: 8px;
  color: var(--muted);
  font-weight: 530;
  font-size: 13px;
  border: 1px solid var(--line);
  padding: 6px 12px;
  min-height: 36px;
  border-radius: 10px;
}
.summary .all { --tone: var(--link); }
.summary .danger { --tone: var(--danger-text); }
.summary .improved { --tone: var(--positive); }
.summary svg { color: var(--tone); font-size: 18px; }
.summary b {
  display: grid;
  place-items: center;
  min-width: 21px;
  height: 21px;
  border-radius: 6px;
  color: var(--tone);
  background: color-mix(in srgb, var(--tone) 11%, transparent);
}
.summary button[aria-pressed=true], .summary button:enabled:hover {
  border-color: color-mix(in srgb, var(--tone) 65%, var(--line));
  background: color-mix(in srgb, var(--tone) 8%, var(--surface));
  color: var(--tone);
}
.summary button:disabled { --tone: var(--muted); opacity: .65; }
.empty {
  width: 100%; justify-content: start; text-align: left; padding: 12px 20px; font-size: 12px; color: var(--muted);
  border-top: 1px solid var(--line); outline-offset: -3px;
}
.empty b { flex: none; }
.empty span { margin-left: 8px; }
.empty:hover { background: var(--surface-soft); }
.empty[aria-expanded=true] svg { transform: rotate(180deg); }
.guide { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 4px 20px; padding: 8px 20px; border-top: 1px solid var(--line); }
.guide .disclosure { flex: 1 1 205px; }
.guide .disclosure:has([aria-expanded=true]) { flex-basis: 100%; }
.guide p { max-width: 94ch; margin: 4px 0 8px; line-height: 1.6; }
.guide .sample { display: flex; align-items: center; gap: 6px; margin: 6px 0; font-size: 12px; }
.sample svg { color: var(--sand); font-size: 16px; }

@container (max-width: 790px) {
  .summary button { padding-inline: 8px; font-size: 12px; gap: 5px; }
  .versions { gap: 6px; }
}
@container (max-width: 680px) {
  .top { align-items: stretch; flex-direction: column; gap: 10px; padding: 15px; }
  .versions { max-width: none; grid-template-columns: auto 1fr auto auto 1fr; }
  .summary { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); padding: 0 15px 14px; }
  .summary button { grid-column: span 2; min-height: 40px; }
  .summary :is(.equal, .missing) { grid-column: span 3; }
  .guide { padding: 7px 15px; }
}
@container (max-width: 460px) {
  .versions { grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); grid-template-areas: 'a . b' 'left swap right'; gap: 5px; }
  .key { grid-area: a; font-size: 12px; }
  .base { grid-area: b; }
  .release-select { grid-area: left; }
  .base-select { grid-area: right; }
  .versions button { grid-area: swap; }
  .empty { display: grid; grid-template-columns: auto 1fr; gap: 2px 6px; padding: 12px 15px; }
  .empty span { grid-column: 2; margin: 0; }
  .summary button { font-size: 12px; padding-inline: 4px; }
  .summary :is(.equal, .missing) svg { display: none; }
}
@container (max-width: 345px) {
  .summary button svg { display: none; }
  .summary button { font-size: 11px; gap: 4px; }
  .versions :deep(.trigger) { padding-inline: 7px; gap: 3px; font-size: 13px; }
}
</style>
