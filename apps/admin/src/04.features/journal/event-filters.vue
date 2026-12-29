<script setup lang="ts">
import type { Source } from '@injurka/trip-contract/admin'
import type { EventFilter, EventQuery } from '~/03.domain/telemetry'
import close from '@iconify-icons/mdi/close'
import filter from '@iconify-icons/mdi/filter-plus-outline'
import { Icon } from '@iconify/vue'
import { computed, ref } from 'vue'
import { date } from '~/01.shared/lib/format'
import { KitButton, KitSelect, KitSwitch } from '~/02.kit'
import { label, sources } from '~/03.domain/telemetry'
import EventConditions from './event-conditions.vue'

const props = defineProps<{ query: EventQuery }>()
const emit = defineEmits<{ change: [EventFilter], reset: [] }>()
const open = ref(false)

const sourceOptions = [
  { value: '', label: 'Все источники' },
  ...(Object.keys(sources) as Source[]).map(value => ({ value, label: sources[value] })),
] as const

function preciseTime(value: string) {
  const ms = new Date(value).getUTCMilliseconds()
  return ms ? `${date(value)}.${String(ms).padStart(3, '0')}` : date(value)
}

const conditions = computed(() => {
  const { operation, screen, sessionId, release, platform, frame, status, code, window } = props.query
  const result: { key: keyof EventFilter, title: string }[] = []
  if (operation)
    result.push({ key: 'operation', title: label(operation) })
  if (screen)
    result.push({ key: 'screen', title: `Экран · ${label(screen)}` })
  if (sessionId)
    result.push({ key: 'sessionId', title: `Сессия ${sessionId}` })
  if (release)
    result.push({ key: 'release', title: `Релиз ${release}` })
  if (platform)
    result.push({ key: 'platform', title: label(platform) })
  if (frame !== undefined)
    result.push({ key: 'frame', title: frame || 'Без стека' })
  if (status !== undefined)
    result.push({ key: 'status', title: status ? `Статус ${status}` : 'Без статуса' })
  if (code !== undefined)
    result.push({ key: 'code', title: code || 'Без кода' })
  if (window)
    result.push({ key: 'window', title: `${preciseTime(window.from)} – ${preciseTime(window.to)} UTC` })
  return result
})
</script>

<template>
  <div class="filters journal-filters">
    <KitSelect
      class="source" label="Источник" :options="sourceOptions" :model-value="query.source ?? ''"
      @update:model-value="emit('change', { source: $event || undefined })"
    />
    <KitSwitch label="Только ошибки" :model-value="query.errors" @update:model-value="emit('change', { errors: $event })" />
    <KitButton class="add" aria-haspopup="dialog" @click="open = true">
      <Icon :icon="filter" />Добавить условие
    </KitButton>
    <button
      v-for="{ key, title } in conditions" :key="key" class="chip" :aria-label="`Убрать условие «${title}»`"
      @click="emit('change', { [key]: undefined })"
    >
      {{ title }}<Icon :icon="close" />
    </button>
    <button v-if="query.actor || query.source || query.errors || conditions.length" class="link" @click="emit('reset')">
      Сбросить всё
    </button>
  </div>
  <EventConditions v-if="open" :query="query" @close="open = false" @change="open = false; emit('change', $event)" />
</template>

<style scoped>
.source { min-width: 183px; }
@container (max-width: 510px) {
  .source { flex: 1; min-width: 120px; }
  .add { flex-basis: 100%; }
}
@container (max-width: 340px) {
  .source :deep(.trigger) { font-size: 12px; padding-inline: 8px; gap: 5px; }
  .journal-filters .toggle { font-size: 12px; gap: 6px; }
}
</style>
