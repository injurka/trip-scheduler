<script setup lang="ts">
import type { ReportQuery } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import magnify from '@iconify-icons/mdi/magnify'
import { Icon } from '@iconify/vue'
import { computed, ref } from 'vue'
import { KitDialog, KitTextField } from '~/02.kit'
import { actions } from '~/03.domain/telemetry'

type Page = ReportQuery['kind']
const props = defineProps<{ pages: Record<Page, { title: string, icon: { body: string } }> }>()
const emit = defineEmits<{ close: [], navigate: [key: Page], journal: [filter: EventFilter], visitors: [term: string] }>()
const term = ref('')
const needle = computed(() => term.value.trim().toLowerCase())
const matches = computed(() => (Object.keys(props.pages) as Page[]).filter(key => props.pages[key].title.toLowerCase().includes(needle.value)))
const operations = computed(() => needle.value ? Object.entries(actions).filter(([id, name]) => `${id} ${name}`.toLowerCase().includes(needle.value)).slice(0, 6) : [])
function choose() {
  if (matches.value[0])
    emit('navigate', matches.value[0])
  else if (operations.value[0])
    emit('journal', { operation: operations.value[0][0] })
  else if (needle.value)
    emit('visitors', term.value.trim())
}
</script>

<template>
  <KitDialog title="Поиск по панели" @close="emit('close')">
    <KitTextField v-model="term" label="Раздел, действие, имя или ID" hide-label placeholder="Раздел, действие, имя или ID" type="search" :icon="magnify" maxlength="80" @keydown.enter.prevent="choose" />
    <div class="matches">
      <button v-for="key in matches" :key="key" @click="emit('navigate', key)">
        <Icon :icon="pages[key].icon" />{{ pages[key].title }}
      </button>
      <button v-for="[operation, name] in operations" :key="operation" @click="emit('journal', { operation })">
        {{ name }} <small>{{ operation }}</small>
      </button>
      <button v-if="needle" @click="emit('visitors', term.trim())">
        <Icon :icon="magnify" />Найти «{{ term.trim() }}» среди посетителей
      </button>
    </div>
  </KitDialog>
</template>

<style scoped>
.matches { max-height: 51dvh; overflow-y: auto; margin-top: 12px; }
button { width: 100%; padding: 11px 12px; border-radius: 10px; justify-content: flex-start; text-align: left; gap: 12px; overflow-wrap: anywhere; }
button svg { color: var(--accent); }
button:hover, button:focus-visible { background: var(--accent-soft); color: var(--accent); outline-offset: -2px; }
small { margin-left: auto; }
</style>
