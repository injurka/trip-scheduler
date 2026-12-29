<script setup lang="ts">
import type { Report } from '@injurka/trip-contract/admin'
import { date } from '~/01.shared/lib/format'
import ServerSummary from '~/05.modules/system/server-summary.vue'
import UsageTables from '~/05.modules/system/usage-tables.vue'

defineProps<{ report: Extract<Report, { kind: 'system' }> }>()
</script>

<template>
  <ServerSummary :report="report" />
  <UsageTables :media="report.storage.media" :ai="report.ai" />
  <p class="note">
    Снимок на {{ date(report.capturedAt) }} UTC. Ресурсы и очередь показаны для ответившего процесса. CPU измерен за 250 мс. Расходы ИИ рассчитаны по текущим ценам моделей.
  </p>
</template>
