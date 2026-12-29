<script setup lang="ts">
import type { Adoption } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { computed } from 'vue'
import { num, pct } from '~/01.shared/lib/format'
import { KitEmptyState, KitSwitch } from '~/02.kit'
import { useViewOption } from '~/03.domain/preferences/view-options'
import { actions } from '~/03.domain/telemetry'
import ScrollTable from './scroll-table.vue'

const props = defineProps<{ operations: Adoption['actions'], viewers?: number }>()
defineEmits<{ journal: [EventFilter] }>()
const all = useViewOption<boolean>('all', false)
const rows = computed(() => props.operations
  .filter(row => all.value || actions[row.operation])
  .sort((a, b) => b.users + b.guests - a.users - a.guests || b.hits - a.hits))
</script>

<template>
  <section class="card sheet">
    <div class="heading">
      <h2>Действия в Trip Scheduler</h2>
      <KitSwitch v-model="all" label="Все операции API" />
    </div>
    <ScrollTable v-if="rows.length" label="Охват действий">
      <table data-table-id="actions" class="records stats">
        <thead><tr><th>Действие</th><th>Охват</th><th>Аккаунты</th><th>Гости</th><th>Успешные вызовы</th><th>Ошибки</th><th>Доля успеха</th></tr></thead>
        <tbody>
          <tr v-for="row in rows" :key="row.operation">
            <td>
              <button class="link" @click="$emit('journal', { operation: row.operation })">
                {{ actions[row.operation] || row.operation }}
              </button>
              <small v-if="actions[row.operation]">{{ row.operation }}</small>
            </td>
            <td data-label="Охват">
              <template v-if="viewers && row.activeVisitors !== undefined">
                {{ pct(row.activeVisitors, viewers) }}
                <small>{{ num(row.activeVisitors) }} из {{ num(viewers) }}</small>
              </template>
              <span v-else>—</span>
            </td>
            <td data-label="Аккаунты">
              {{ num(row.users) }}
            </td>
            <td data-label="Гости">
              {{ num(row.guests) }}
            </td>
            <td data-label="Успешные вызовы">
              {{ num(row.hits) }}
            </td>
            <td data-label="Ошибки">
              <button v-if="row.errors" class="link danger" @click="$emit('journal', { operation: row.operation, errors: true })">
                {{ num(row.errors) }}
              </button>
              <span v-else>0</span>
            </td>
            <td data-label="Доля успеха">
              {{ pct(row.hits, row.hits + row.errors) }}
            </td>
          </tr>
        </tbody>
      </table>
    </ScrollTable>
    <KitEmptyState v-else>
      За этот период действий нет
    </KitEmptyState>
  </section>
</template>
