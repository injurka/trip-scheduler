<script setup lang="ts">
import type { Overview, Period } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { computed } from 'vue'
import AudienceSummary from '~/05.modules/overview/audience-summary.vue'
import Heatmap from '~/05.modules/overview/heatmap.vue'
import Platforms from '~/05.modules/overview/platforms.vue'
import Problems from '~/05.modules/overview/problems.vue'
import Trend from '~/05.modules/overview/trend.vue'
import UsageRanking from '~/05.modules/overview/usage-ranking.vue'

const props = defineProps<{ report: Overview, days: Period, customRange?: boolean }>()
const emit = defineEmits<{ journal: [EventFilter], visitors: [] }>()
const hourly = computed(() => props.report.insights
  ? props.report.insights.start.slice(0, 10) === props.report.insights.end.slice(0, 10)
  : props.days === 1)
</script>

<template>
  <AudienceSummary :report="report" :hourly="hourly" :custom-range="customRange" @journal="emit('journal', $event)" @visitors="emit('visitors')" />
  <div class="split wide">
    <Trend :rows="report.trend" :hourly="hourly" />
    <Platforms :platforms="report.platforms" :views="report.totals.views" />
  </div>
  <div v-if="report.insights" class="split wide">
    <Heatmap :rows="report.insights.heatmap" />
    <Problems :items="report.insights.problems" @journal="emit('journal', $event)" />
  </div>
  <UsageRanking :usage="report.usage" @journal="emit('journal', $event)" />
  <p class="note">
    Посетители — уникальные аккаунты и гостевые ID. Один человек может попасть в обе группы. Длительность сессии измеряем от первого до последнего события в периоде. При одном событии она равна нулю. Для p95 приведено время, в которое укладывается 95% замеров.
  </p>
</template>
