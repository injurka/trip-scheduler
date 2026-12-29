<script setup lang="ts">
import type { ReleasesReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { adminPlatforms } from '@injurka/trip-contract/admin'
import { nextTick, ref, useTemplateRef } from 'vue'
import { KitButton, KitDialog, KitEmptyState, KitSelect } from '~/02.kit'
import { label } from '~/03.domain/telemetry'
import { useReleaseComparison } from '~/04.features/diagnostics/use-release-comparison'
import ReleaseComparison from '~/05.modules/diagnostics/release-comparison.vue'
import ReleaseList from '~/05.modules/diagnostics/release-list.vue'

const props = defineProps<{ report: ReleasesReport }>()
defineEmits<{ journal: [EventFilter] }>()
const platform = defineModel<typeof adminPlatforms[number]>('platform')
const platforms = [{ value: '' as const, label: 'Все платформы' }, ...adminPlatforms.map(value => ({ value, label: label(value) }))]
const tolerances = ['0', '1', '3', '5', '10'].map(value => ({ value, label: value === '0' ? 'Любое изменение' : `Свыше ${value}%` }))
const custom = ref(false)
const overrides = [{ value: '', label: 'Общий допуск' }, ...tolerances]
const { tolerance, limits, override, current, base, select, compareWith, options, baseOptions, metrics } = useReleaseComparison(() => props.report)
const comparison = useTemplateRef('comparison')

async function compareFromList(release: string) {
  compareWith(release)
  await nextTick()
  comparison.value?.focus()
}
</script>

<template>
  <div class="filters">
    <KitSelect label="Платформа" :model-value="platform ?? ''" :options="platforms" @update:model-value="platform = $event || undefined" />
    <KitSelect v-model="tolerance" label="Относительное изменение" :options="tolerances" />
    <KitButton v-if="base" @click="custom = true">
      Допуски по метрикам{{ Object.keys(limits).length ? ` · ${Object.keys(limits).length}` : '' }}
    </KitButton>
    <small v-if="tolerance !== '0' || Object.keys(limits).length">Изменения в пределах допуска от базы не выделяем. При нулевой базе учитываем любое изменение.</small>
  </div>
  <KitDialog v-if="custom" title="Допуски по метрикам" @close="custom = false">
    <p>Для каждой метрики можно задать свой порог. Общий допуск · {{ tolerance }}% от базы.</p>
    <div class="limits">
      <KitSelect v-for="row in metrics" :key="row.id" :label="row.title" :model-value="limits[row.id]?.toString() ?? ''" :options="overrides" @update:model-value="override(row.id, $event)" />
    </div>
    <KitButton variant="primary" @click="custom = false">
      Готово
    </KitButton>
  </KitDialog>
  <template v-if="current">
    <ReleaseComparison
      ref="comparison" :release="current.release" :base="base?.release" :options="options" :base-options="baseOptions"
      :metrics="metrics" @select="select" @compare="compareWith"
    />
    <ReleaseList
      :releases="report.releases" :current="current.release" :base="base?.release"
      @compare="compareFromList" @journal="$emit('journal', { ...$event, platform })"
    />
  </template>
  <KitEmptyState v-else class="card">
    За этот период нет событий с версией приложения
  </KitEmptyState>
</template>

<style scoped>
.limits { margin-block: 14px; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); gap: 12px; }
</style>
