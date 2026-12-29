<script setup lang="ts">
import type { Adoption } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import ActionTable from '~/05.modules/adoption/action-table.vue'
import ReturnRates from '~/05.modules/adoption/return-rates.vue'

defineProps<{ report: Adoption }>()
const emit = defineEmits<{ journal: [EventFilter] }>()
</script>

<template>
  <ReturnRates :returns="report.returns" />
  <ActionTable :operations="report.actions" @journal="emit('journal', $event)" />
  <p class="note">
    Аккаунты и гости считаются по уникальным ID успешных вызовов. На момент входа по паролю посетитель ещё гость. Одно действие может вызвать несколько запросов.
  </p>
</template>
