<script setup lang="ts">
import type { TripPopularity } from '@injurka/trip-contract/admin'
import { computed, ref } from 'vue'
import { num, pct } from '~/01.shared/lib/format'
import { KitButton, KitEmptyState, KitMeter } from '~/02.kit'
import { ranks } from './ranks'

const props = defineProps<{
  title: string
  items: TripPopularity['sections'] | TripPopularity['days']
  by: 'views' | 'visitors'
  days?: boolean
  limited?: boolean
  audience?: number
}>()
const rows = computed(() => ranks(props.items, props.by))
const expanded = ref(false)
const visible = computed(() => expanded.value ? rows.value : rows.value.slice(0, 5))
</script>

<template>
  <section class="ranking card">
    <div class="heading">
      <h2>{{ title }}</h2>
      <small>{{ by === 'views' ? 'Открытия' : 'Посетители' }}</small>
    </div>
    <KitEmptyState v-if="!rows.length">
      {{ days ? 'Дней в маршруте пока нет' : 'Открытий разделов пока нет' }}
    </KitEmptyState>
    <ol v-else>
      <li v-for="row in visible" :key="row.key">
        <div>
          <b>{{ row.title }}</b>
          <strong>{{ num(row.value) }}</strong>
        </div>
        <KitMeter :label="row.title" :value="row.value" :max="rows[0].value" :violet="days" />
        <small>
          {{ by === 'views' ? `Посетителей · ${num(row.visitors)}` : `Открытий · ${num(row.views)}` }}
          <template v-if="row.tripViewers != null && audience">
            · Охват {{ pct(row.tripViewers, audience) }} ({{ num(row.tripViewers) }} из {{ num(audience) }})
          </template>
          <template v-if="row.detail">
            · {{ row.detail }}
          </template>
        </small>
      </li>
    </ol>
    <KitButton v-if="rows.length > 5" variant="ghost" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? 'Свернуть' : `Показать все · ${num(rows.length)}` }}
    </KitButton>
    <small v-if="limited">В рейтинге первые 100 дней по выбранному показателю.</small>
  </section>
</template>

<style scoped>
.ranking { min-width: 0; }
.heading { margin: 0; }
ol { margin: 0; padding: 0; list-style: none; }
li { display: grid; gap: 6px; padding: 13px 0; }
li + li { border-top: 1px solid var(--line); }
li > div { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; }
b { font-size: 14px; font-weight: 550; overflow-wrap: anywhere; }
strong { font-size: 16px; }
</style>
