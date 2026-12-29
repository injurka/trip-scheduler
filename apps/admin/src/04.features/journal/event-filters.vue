<script setup lang="ts">
import type { Source } from '@injurka/trip-contract/admin'
import type { EventFilter, EventQuery } from '~/03.domain/telemetry'
import close from '@iconify-icons/mdi/close'
import { Icon } from '@iconify/vue'
import { KitSelect, KitSwitch } from '~/02.kit'
import { label, sources } from '~/03.domain/telemetry'

defineProps<{ query: EventQuery }>()
const emit = defineEmits<{ change: [EventFilter], reset: [] }>()

const sourceOptions = [
  { value: '', label: 'Все источники' },
  ...(Object.keys(sources) as Source[]).map(value => ({ value, label: sources[value] })),
] as const

function selectSource(value: Source | '') {
  emit('change', { source: value || undefined, operation: undefined, screen: undefined, frame: undefined, code: undefined, status: undefined })
}
</script>

<template>
  <div class="filters">
    <KitSelect
      class="filter-sort" label="Источник" :options="sourceOptions" :model-value="query.source ?? ''"
      @update:model-value="selectSource"
    />
    <KitSwitch label="Только ошибки" :model-value="query.errors" @update:model-value="emit('change', { errors: $event })" />
    <button v-if="query.operation" class="chip" @click="emit('change', { operation: undefined, screen: undefined })">
      {{ label(query.operation) }} {{ query.screen ? `· ${label(query.screen)}` : '' }}<Icon :icon="close" />
    </button>
    <button v-if="query.sessionId" class="chip" @click="emit('change', { sessionId: undefined })">
      Сессия {{ query.sessionId }}<Icon :icon="close" />
    </button>
    <button v-if="query.release" class="chip" @click="emit('change', { release: undefined })">
      Релиз {{ query.release }}<Icon :icon="close" />
    </button>
    <button v-if="query.frame !== undefined" class="chip" @click="emit('change', { frame: undefined })">
      {{ query.frame || 'Без стека' }}<Icon :icon="close" />
    </button>
    <button v-if="query.status !== undefined || query.code !== undefined" class="chip" @click="emit('change', { code: undefined, status: undefined })">
      {{ query.status }} {{ query.code || 'Без кода' }}<Icon :icon="close" />
    </button>
    <button v-if="query.actor || query.source || query.operation || query.errors || query.release || query.sessionId || query.frame !== undefined || query.code !== undefined || query.status !== undefined" class="link" @click="emit('reset')">
      Сбросить всё
    </button>
  </div>
</template>
