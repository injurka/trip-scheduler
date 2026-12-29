<script setup lang="ts">
import type { ReleasesReport } from '@injurka/trip-contract/admin'
import { num } from '~/01.shared/lib/format'
import { KitSelect } from '~/02.kit'
import { useReleaseComparison } from '~/04.features/diagnostics/use-release-comparison'

const props = defineProps<{ report: ReleasesReport }>()
const { current, base, selected, baseline, options, baseOptions, metrics } = useReleaseComparison(() => props.report)
</script>

<template>
  <section v-if="current" class="card sheet">
    <div class="heading">
      <h2>Сравнение версий</h2>
      <div class="versions">
        <span>Релиз</span>
        <KitSelect :model-value="current.release" label="Релиз" :options="options" @update:model-value="selected = $event" />
        <template v-if="base">
          <span>Сравнить с</span>
          <KitSelect :model-value="base.release" label="Базовая версия" :options="baseOptions" @update:model-value="baseline = $event" />
        </template>
      </div>
    </div>
    <div class="table-wrap">
      <table class="records stats">
        <thead>
          <tr>
            <th>Показатель</th>
            <th>{{ current.release }}</th>
            <th v-if="base">
              {{ base.release }}
            </th>
            <th v-if="base">
              Разница
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="metric in metrics" :key="metric.title">
            <td>{{ metric.title }}</td>
            <td :data-label="current.release">
              <b>{{ metric.current }}</b>
            </td>
            <td v-if="base" :data-label="base.release">
              {{ metric.previous }}
            </td>
            <td v-if="base" data-label="Разница" :class="metric.tone">
              {{ metric.change }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="note">
      Замеры запуска в версии {{ current.release }} · {{ num(current.readySamples) }}.
      <template v-if="base">
        В версии {{ base.release }} · {{ num(base.readySamples) }}.
      </template>
      Для FCP, LCP, INP и CLS приведён p75. У CLS нет единиц измерения. Прочерк означает отсутствие замеров.
      <template v-if="!base">
        Для сравнения нужны данные ещё одной версии.
      </template>
    </p>
  </section>
</template>

<style scoped>
.versions { display: flex; align-items: center; gap: 8px; max-width: 100%; color: var(--muted); font-size: 13px; }
.improved { color: var(--accent); }
.note { padding: 14px 20px; }
@media (max-width: 520px) {
  .versions { display: grid; width: 100%; grid-template-columns: max-content minmax(0, 1fr); margin-top: 6px; }
}
</style>
