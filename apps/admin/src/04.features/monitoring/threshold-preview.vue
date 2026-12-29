<script setup lang="ts">
import type { AlertsReport } from '@injurka/trip-contract/admin'
import { computed, ref, watch } from 'vue'
import { date, num } from '~/01.shared/lib/format'
import { KitSwitch } from '~/02.kit'
import { alertValue } from '~/03.domain/monitoring'

const props = defineProps<{
  rule: AlertsReport['rules'][number]
  threshold: number
  enabled: boolean
  stale: boolean
  historicalAt?: string | null
}>()
const historical = ref(false)
const value = computed(() => historical.value ? props.rule.historicalValue ?? null : props.rule.value)
const week = computed(() => props.rule.week)
const crossings = computed(() => week.value?.rises.filter(([before, after]) => before < props.threshold && props.threshold <= after).length)
watch(() => props.historicalAt, () => {
  historical.value = false
})
</script>

<template>
  <div class="preview">
    <KitSwitch v-if="historicalAt" v-model="historical" label="Снимок за период" :aria-label="`Снимок за период · ${date(historicalAt)} UTC`" />
    <p role="status">
      <strong v-if="historical && historicalAt">Архив · {{ date(historicalAt) }} UTC</strong>
      <strong v-else>Последний снимок</strong>
      <template v-if="!enabled">
        Правило отключено.
      </template>
      <template v-else-if="stale && !historical">
        Актуального замера нет. Проверьте порог после обновления снимка.
      </template>
      <template v-else-if="value === null">
        Пока недостаточно данных для проверки.
      </template>
      <template v-else>
        {{ alertValue(rule.metric, value) }} {{ value >= threshold ? '≥' : '<' }} {{ alertValue(rule.metric, threshold) }}.
        {{ value >= threshold ? 'Порог достигнут.' : 'Порог не достигнут.' }}
      </template>
    </p>
    <p v-if="week">
      <strong>За последние 7 дней</strong>
      <template v-if="week.measured">
        Оценка числа срабатываний · {{ num(crossings ?? 0) }}.
        Замеров {{ num(week.measured) }} из {{ num(week.expected) }}.
      </template>
      <template v-else>
        Нет подходящих замеров.
      </template>
    </p>
    <small v-if="week?.measured">
      Считаем переходы через порог, включая первое превышение в начале окна. Пропуски не завершают превышение.
      <template v-if="rule.metric === 'dailyUsd'">Новые сутки UTC начинаются с нуля.</template>
      <template v-if="rule.metric === 'newErrorVisitors'">Смену группы ошибок внутри превышения не учитываем.</template>
    </small>
    <small>Проверка без отправки и записи в журнал.</small>
  </div>
</template>

<style scoped>
.preview { display: grid; justify-items: start; gap: 6px; background: var(--accent-soft); color: var(--link); border-radius: 10px; padding: 10px 12px; }
strong { display: block; margin-bottom: 4px; }
</style>
