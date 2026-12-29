<script setup lang="ts">
import type { ReleasesReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { nextTick, useTemplateRef } from 'vue'
import { KitEmptyState } from '~/02.kit'
import { useReleaseComparison } from '~/04.features/diagnostics/use-release-comparison'
import ReleaseComparison from '~/05.modules/diagnostics/release-comparison.vue'
import ReleaseList from '~/05.modules/diagnostics/release-list.vue'

const props = defineProps<{ report: ReleasesReport }>()
defineEmits<{ journal: [EventFilter] }>()
const { current, base, select, compareWith, options, baseOptions, metrics } = useReleaseComparison(() => props.report)
const comparison = useTemplateRef('comparison')

async function compareFromList(release: string) {
  compareWith(release)
  await nextTick()
  comparison.value?.focus()
}
</script>

<template>
  <template v-if="current">
    <ReleaseComparison
      ref="comparison" :release="current.release" :base="base?.release" :options="options" :base-options="baseOptions"
      :metrics="metrics" @select="select" @compare="compareWith"
    />
    <ReleaseList
      :releases="report.releases" :current="current.release" :base="base?.release"
      @compare="compareFromList" @journal="$emit('journal', $event)"
    />
  </template>
  <KitEmptyState v-else class="card">
    За этот период нет событий с версией приложения
  </KitEmptyState>
</template>
