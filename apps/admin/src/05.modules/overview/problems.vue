<script setup lang="ts">
import type { OverviewInsights } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { date, num } from '~/01.shared/lib/format'
import { KitButton, KitEmptyState } from '~/02.kit'
import { actions, label, sources } from '~/03.domain/telemetry'

defineProps<{ items: OverviewInsights['problems'] }>()
defineEmits<{ journal: [EventFilter] }>()
</script>

<template>
  <section class="card">
    <div class="heading">
      <h2>Частые проблемы</h2>
      <KitButton v-if="items.length" variant="ghost" @click="$emit('journal', { errors: true })">
        Все ошибки
      </KitButton>
    </div>
    <KitEmptyState v-if="!items.length">
      Ошибок за период не зарегистрировано
    </KitEmptyState>
    <KitButton
      v-for="item in items" :key="item.source + item.operation" class="problem" variant="ghost"
      @click="$emit('journal', { operation: item.operation, source: item.source, errors: true })"
    >
      <span>
        {{ actions[item.operation] || label(item.operation) }}
        <small>{{ sources[item.source] }} · {{ date(item.lastSeen) }} UTC</small>
      </span>
      <span>
        <b class="danger">{{ num(item.hits) }}</b>
        <small>Посетители {{ num(item.visitors) }}</small>
      </span>
    </KitButton>
  </section>
</template>

<style scoped>
.problem { width: 100%; padding: 9px 5px; justify-content: space-between; border-top: 1px solid var(--line); border-radius: 0; color: var(--ink); }
.problem span { text-align: left; min-width: 0; overflow-wrap: anywhere; }
.problem span + span { text-align: right; }
.problem small { margin-top: 3px; font-size: 11px; font-weight: 400; }
</style>
