<script setup lang="ts">
import type { ReportFreshness } from '@injurka/trip-contract/admin'
import flag from '@iconify-icons/mdi/flag-outline'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { quiet } from '~/03.domain/reports/coverage'

const props = defineProps<{ freshness: ReportFreshness }>()
defineEmits<{ open: [target: 'issues' | 'incidents' | 'ai' | 'system'] }>()
const attention = computed(() => props.freshness.attention)
const warning = computed(() => !props.freshness.enabled ? 'Сбор отключён' : !props.freshness.lastReceivedAt ? 'Событий пока нет' : quiet(props.freshness) ? 'Больше часа без событий' : '')
</script>

<template>
  <section v-if="attention?.incidents || attention?.regressions || attention?.budgetExceeded || warning" class="attention">
    <h2><Icon :icon="flag" />Требует внимания</h2>
    <button v-if="attention?.incidents" @click="$emit('open', 'incidents')">
      Открытые инциденты · {{ attention.incidents }}
    </button>
    <button v-if="attention?.regressions" @click="$emit('open', 'issues')">
      Регрессии за период · {{ attention.regressions }}
    </button>
    <button v-if="attention?.budgetExceeded" @click="$emit('open', 'ai')">
      Превышен бюджет ИИ за сегодня
    </button>
    <button v-if="warning" @click="$emit('open', 'system')">
      {{ warning }}
    </button>
  </section>
</template>

<style scoped>
.attention, h2 { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; }
.attention { border: 1px solid var(--line); background: var(--surface); padding: 10px 14px; border-radius: 14px; border-inline-start: 4px solid var(--sand); }
h2 { font-size: 15px; gap: 6px; }
button { min-height: 34px; padding: 4px 9px; color: var(--link); background: var(--surface-soft); border-radius: 8px; font-size: 13px; font-weight: 580; }
button:hover { text-decoration: underline; }
</style>
