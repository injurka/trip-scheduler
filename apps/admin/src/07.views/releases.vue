<script setup lang="ts">
import type { ReleasesReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { KitEmptyState } from '~/02.kit'
import ReleaseComparison from '~/05.modules/diagnostics/release-comparison.vue'
import ReleaseList from '~/05.modules/diagnostics/release-list.vue'

defineProps<{ report: ReleasesReport }>()
defineEmits<{ journal: [EventFilter] }>()
</script>

<template>
  <template v-if="report.releases.length">
    <ReleaseComparison :report="report" />
    <ReleaseList :releases="report.releases" @journal="$emit('journal', $event)" />
    <p class="note">
      До 50 версий с последними событиями за период. В подсчёт входят только события с известной версией.
      Выберите релиз или число ошибок, чтобы открыть журнал.
    </p>
  </template>
  <KitEmptyState v-else class="card">
    За этот период нет событий с версией приложения
  </KitEmptyState>
</template>
