<script setup lang="ts">
import type { AlertsReport } from '@injurka/trip-contract/admin'
import { computed, ref, watch } from 'vue'
import { date } from '~/01.shared/lib/format'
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
    <small>Проверка без отправки и записи в журнал.</small>
  </div>
</template>

<style scoped>
.preview { display: grid; justify-items: start; gap: 6px; background: var(--accent-soft); color: var(--link); border-radius: 10px; padding: 10px 12px; }
strong { display: block; margin-bottom: 4px; }
</style>
