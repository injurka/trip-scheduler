<script setup lang="ts">
import type { Overview } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import right from '@iconify-icons/mdi/chevron-right'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { num } from '~/01.shared/lib/format'
import { KitButton, KitEmptyState, KitMeter } from '~/02.kit'
import { label } from '~/03.domain/telemetry'

const props = defineProps<{ usage: Overview['usage'], screens: boolean, sections: boolean }>()
defineEmits<{ journal: [EventFilter] }>()
const groups = computed(() => [
  { title: 'Экраны', key: 'page.view', visible: props.screens },
  { title: 'Разделы поездки', key: 'trip.section', visible: props.sections },
].filter(group => group.visible).map(group => ({ ...group, items: props.usage.filter(row => row.operation === group.key) })))
</script>

<template>
  <div :class="{ split: groups.length > 1 }">
    <section v-for="group in groups" :key="group.key" class="card ranks">
      <div class="heading">
        <h2>{{ group.title }}</h2><small>Посетители / открытия</small>
      </div>
      <KitEmptyState v-if="!group.items.length">
        За этот период открытий нет
      </KitEmptyState>
      <div v-else class="rank-list">
        <KitButton
          v-for="item in group.items"
          :key="item.screen ?? ''" variant="ghost"
          @click="$emit('journal', { operation: item.operation, screen: item.screen ?? undefined })"
        >
          <span>{{ label(item.screen) }}</span>
          <KitMeter
            class="rank-meter" :max="group.items[0].hits" :value="item.hits"
            :label="label(item.screen)" :violet="group.key === 'trip.section'"
          />
          <span class="rank-value">{{ num(item.visitors) }} / <b>{{ num(item.hits) }}</b></span>
          <Icon :icon="right" />
        </KitButton>
      </div>
    </section>
  </div>
</template>

<style scoped>
.rank-list { max-height: 314px; overflow: auto; }
.rank-list button {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(42px, .75fr) minmax(0, .7fr) 17px;
  width: 100%;
  min-height: 46px;
  padding: 10px 4px;
  gap: 9px;
  border-radius: 0;
  border-top: 1px solid var(--line);
  color: var(--ink);
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  overflow-wrap: anywhere;
}
.rank-list button:focus-visible { outline-offset: -2px; }
.rank-list svg { color: var(--muted); font-size: 17px; transition: transform .18s var(--ease), color .18s; }
.rank-value { color: var(--muted); text-align: right; }
.rank-value b { color: var(--ink); }
@media (hover: hover) {
  .rank-list button:hover { color: var(--link); background: var(--accent-soft); }
  .rank-list button:hover svg { color: var(--accent); transform: translateX(2px); }
}
@media (max-width: 520px) {
  .rank-list button { grid-template-columns: minmax(0, 1fr) auto 17px; gap: 7px; }
  .rank-meter { grid-row: 2; grid-column: 1 / 3; height: 5px; }
  .rank-list svg { grid-column: 3; grid-row: 1 / 3; }
}
</style>
