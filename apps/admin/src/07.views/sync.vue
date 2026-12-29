<script setup lang="ts">
import type { SyncReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import DeviceList from '~/05.modules/diagnostics/device-list.vue'
import SyncSummary from '~/05.modules/diagnostics/sync-summary.vue'

defineProps<{ report: SyncReport }>()
defineEmits<{ journal: [EventFilter] }>()
</script>

<template>
  <SyncSummary :totals="report.totals" @journal="$emit('journal', $event)" />
  <DeviceList :report="report" @journal="$emit('journal', $event)" />
  <p class="note">
    Возраст снимка и время с последней отправки указаны на конец периода. Выделены снимки от часа и рост между двумя последними замерами. Пока устройство в офлайне, новые события остаются на нём.
    Идентификатор установки отдельный для каждого аккаунта. Выберите устройство, чтобы открыть журнал посетителя.
  </p>
</template>
