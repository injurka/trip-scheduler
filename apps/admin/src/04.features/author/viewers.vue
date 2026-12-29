<script setup lang="ts">
import type { ContentViewer } from '@injurka/trip-contract/admin'
import type { SessionFilter } from '~/03.domain/telemetry/queries'
import { date, num } from '~/01.shared/lib/format'
import { KitButton, KitCopy, KitEmptyState } from '~/02.kit'

defineProps<{ items: ContentViewer[], ownerId: string, title: string }>()
defineEmits<{ open: [filter: SessionFilter] }>()
</script>

<template>
  <section class="card sheet">
    <div class="heading">
      <h2>{{ title }}</h2>
      <small>Время в UTC</small>
    </div>
    <KitEmptyState v-if="!items.length">
      Просмотров по выбранным условиям нет
    </KitEmptyState>
    <div v-else class="table-wrap">
      <table data-table-id="viewers" class="records stats">
        <thead>
          <tr>
            <th>Посетитель</th>
            <th>Просмотры</th>
            <th>Первый просмотр</th>
            <th>Последний просмотр</th>
            <th>Сессия</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in items" :key="item.actor.kind + item.actor.id">
            <td>
              <button type="button" class="link" @click="$emit('open', { actor: item.actor })">
                {{ item.actor.kind === 'guest' ? 'Гость' : item.name || 'Аккаунт' }} · {{ item.actor.id.slice(0, 8) }}
              </button>
              <small v-if="item.actor.kind === 'user' && item.actor.id === ownerId" class="owner">Автор</small>
              <div class="identifier">
                <code>{{ item.actor.kind === 'user' ? 'User ID' : 'Guest ID' }} · {{ item.actor.id }}</code>
                <KitCopy :value="item.actor.id" />
              </div>
            </td>
            <td data-label="Просмотры">
              <b>{{ num(item.views) }}</b>
            </td>
            <td data-label="Первый просмотр">
              {{ date(item.firstSeen) }}
            </td>
            <td data-label="Последний просмотр">
              {{ date(item.lastSeen) }}
            </td>
            <td data-label="Последняя сессия" :data-csv="item.sessionId || '—'">
              <KitButton v-if="item.sessionId" variant="ghost" :aria-label="`Сессия посетителя ${item.actor.id.slice(0, 8)}`" @click="$emit('open', { actor: item.actor, sessionId: item.sessionId })">
                Открыть
              </KitButton>
              <span v-else>—</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
td:first-child { white-space: normal; overflow-wrap: anywhere; }
.identifier { display: flex; align-items: center; gap: 3px; color: var(--muted); }
.identifier code { text-align: left; overflow-wrap: anywhere; font-size: 11px; }
.owner { display: inline-block; margin-left: 6px; color: var(--success); }
.link { font-weight: 600; text-align: left; }
@container (max-width: 860px) {
  th, td { white-space: normal; }
}
</style>
