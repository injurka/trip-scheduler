<script setup lang="ts">
import type { EventRow } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { ref, useTemplateRef, watch } from 'vue'
import { date, ms, size } from '~/01.shared/lib/format'
import { KitDisclosure, KitEmptyState } from '~/02.kit'
import { actions, label, sources } from '~/03.domain/telemetry'

const props = defineProps<{ rows: EventRow[], focus?: number }>()
defineEmits<{ journal: [filter: EventFilter] }>()
const list = useTemplateRef('list')
const active = ref<number>()
function highlight(id?: number) {
  active.value = id
  const node = list.value?.querySelector<HTMLElement>(`[data-event="${id}"]`)
  node?.focus({ preventScroll: true })
  node?.scrollIntoView({ block: 'center' })
}
watch([list, () => props.focus], () => highlight(props.focus), { flush: 'post' })
function nextFailure() {
  const index = props.rows.findIndex(row => row.id === active.value)
  highlight((props.rows.slice(index + 1).find(row => row.failed) ?? props.rows.find(row => row.failed))?.id)
}
const time = (item: EventRow) => item.occurredAt ?? item.createdAt
function gap(i: number) {
  const elapsed = Date.parse(time(props.rows[i])) - Date.parse(time(props.rows[i - 1]))
  return elapsed >= 60000 ? `+${Math.floor(elapsed / 60000)} мин ${Math.floor(elapsed % 60000 / 1000)} с` : `+${ms(elapsed)}`
}
</script>

<template>
  <section class="card">
    <div class="heading">
      <h2>Хронология сессии</h2><small>Время события · UTC</small>
    </div>
    <KitEmptyState v-if="!rows.length">
      Подходящих событий нет
    </KitEmptyState>
    <button v-if="rows.some(row => row.failed)" class="link" @click="nextFailure">
      К следующей ошибке на странице
    </button>
    <ol ref="list">
      <li v-for="(event, i) in rows" :key="event.id" :data-event="event.id" tabindex="-1" :class="{ highlighted: active === event.id, failed: event.failed, client: event.source === 'client' }">
        <div>
          <time>{{ date(time(event)) }}</time>
          <small v-if="i">{{ gap(i) }}</small>
        </div>
        <div class="body">
          <button class="link" @click="$emit('journal', { operation: event.operation, source: event.source })">
            {{ actions[event.operation] || label(event.operation) }}
          </button>
          <p>{{ sources[event.source] }} {{ event.screen ? `· ${label(event.screen)}` : '' }} {{ event.status ?? '' }} {{ event.code }}</p>
          <small v-if="event.queueSize != null">В очереди · {{ event.queueSize }}</small>
          <KitDisclosure v-if="event.stack" label="Стек вызовов">
            <pre>{{ event.stack }}</pre>
          </KitDisclosure>
        </div>
        <div class="duration">
          <b v-if="event.durationMs !== null">{{ ms(event.durationMs) }}</b>
          <b v-if="event.cls != null">CLS {{ event.cls }}</b>
          <small v-if="event.bytes !== null">{{ size(event.bytes) }}</small>
        </div>
      </li>
    </ol>
    <p class="note">
      Интервал показан между видимыми событиями. Время клиентских событий зависит от часов устройства. Фоновые запросы тоже попадают в журнал.
    </p>
  </section>
</template>

<style scoped>
ol { padding: 0; list-style: none; }
.highlighted { background: var(--surface-soft); outline: 2px solid var(--link); outline-offset: 3px; border-radius: 6px; }
li { display: grid; grid-template-columns: 135px minmax(0, 1fr) auto; gap: 0 16px; padding: 12px 0; font-size: 13px; }
time { display: block; margin: 5px 0 2px; font-weight: 560; }
.body { position: relative; border-left: 2px solid var(--line); padding-left: 20px; margin: -12px 0; padding-block: 12px; }
.body::before { content: ''; position: absolute; top: 22px; left: -6px; width: 10px; height: 10px; background: var(--blue); border-radius: 50%; box-shadow: 0 0 0 4px var(--surface); }
.client .body::before { background: var(--accent); }
.failed .body::before { background: var(--danger); }
.failed .link, .failed p { color: var(--danger-text); }
.duration { padding-top: 5px; text-align: right; }
button, pre { overflow-wrap: anywhere; white-space: pre-wrap; }
@media (max-width: 580px) {
  li { grid-template-columns: 82px minmax(0, 1fr); gap: 0 9px; font-size: 12px; }
  time { max-width: 62px; font-variant-numeric: tabular-nums; }
  .duration { grid-column: 1; grid-row: 2; text-align: left; }
  .body { grid-row: span 2; padding-left: 13px; }
}
</style>
