<script setup lang="ts">
import type { Adoption } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import ActionTable from '~/05.modules/adoption/action-table.vue'
import ReturnMethods from '~/05.modules/adoption/return-methods.vue'
import ReturnRates from '~/05.modules/adoption/return-rates.vue'

defineProps<{ report: Adoption }>()
const emit = defineEmits<{ journal: [EventFilter] }>()
</script>

<template>
  <ReturnMethods current="adoption" />
  <ReturnRates :returns="report.returns" />
  <ActionTable :operations="report.actions" :viewers="report.viewers" @journal="emit('journal', $event)" />
  <p class="note">
    Аккаунты и гости считаются по уникальным ID успешных вызовов. На момент входа по паролю посетитель ещё гость. Одно действие может вызвать несколько запросов.
    Охват показывает долю посетителей с просмотром страницы за период, которые успешно вызвали операцию хотя бы один раз за тот же период.
  </p>
</template>
