<script setup lang="ts">
import type { Actor, Events } from '@injurka/trip-contract/admin'
import close from '@iconify-icons/mdi/close'
import history from '@iconify-icons/mdi/history'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { date, num } from '~/01.shared/lib/format'
import { KitButton, KitCopy, KitDisclosure, vTooltip } from '~/02.kit'
import { label } from '~/03.domain/telemetry'

const props = defineProps<{ actor: Actor, report?: Events }>()
const emit = defineEmits<{ clear: [], session: [id: string] }>()
const visitor = computed(() => props.report?.visitor)
</script>

<template>
  <section class="card visitor-summary">
    <div class="heading">
      <div>
        <h2>{{ actor.kind === 'guest' ? 'Гость' : visitor?.name || 'Аккаунт' }}</h2>
        <code>{{ actor.kind === 'guest' ? 'Guest ID' : 'User ID' }} · {{ actor.id }} <KitCopy :value="actor.id" /></code>
      </div>
      <KitButton @click="emit('clear')">
        Все посетители<Icon :icon="close" />
      </KitButton>
    </div>
    <div v-if="visitor" class="summary">
      <span>Первое событие <b>{{ date(visitor.firstSeen) }}</b></span>
      <span>Последнее <b>{{ date(visitor.lastSeen) }}</b></span>
      <span>Активных дней <b>{{ num(visitor.activeDays) }}</b></span>
      <span>Сессии <b>{{ num(visitor.sessions) }}</b></span>
      <span>Просмотры <b>{{ num(visitor.views) }}</b></span>
      <span>API <b>{{ num(visitor.requests) }}</b></span>
      <span>Ошибки <b>{{ num(visitor.errors) }}</b></span>
    </div>
    <small>Показатели за весь выбранный период, время в UTC</small>
    <KitDisclosure v-if="report?.sessions.length" class="sessions" :icon="history" :label="`Последние сессии · ${report.sessions.length}`">
      <div class="table-wrap">
        <table class="records stats">
          <thead><tr><th>Сессия</th><th>Платформа</th><th>Начало</th><th>Последнее событие</th><th>Просмотры</th><th>API</th><th>Ошибки</th></tr></thead>
          <tbody>
            <tr v-for="row in report.sessions" :key="row.id">
              <td data-label="Сессия">
                <button v-tooltip="row.id" class="link" @click="emit('session', row.id)">
                  {{ row.id.slice(0, 8) }}
                </button>
              </td>
              <td data-label="Платформа">
                {{ label(row.platform) }}
              </td>
              <td data-label="Начало">
                {{ date(row.firstSeen) }}
              </td>
              <td data-label="Последнее событие">
                {{ date(row.lastSeen) }}
              </td>
              <td data-label="Просмотры">
                {{ num(row.views) }}
              </td>
              <td data-label="API">
                {{ num(row.requests) }}
              </td>
              <td data-label="Ошибки" :class="{ danger: row.errors }">
                {{ num(row.errors) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </KitDisclosure>
  </section>
</template>

<style scoped>
.summary { margin: 16px 0; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 24px; color: var(--muted); font-size: 13px; }
.summary b { color: var(--ink); font-size: 14px; margin-left: 4px; }
.sessions { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line); }
.sessions .table-wrap { margin-top: 10px; max-height: 290px; }
.sessions th { position: sticky; top: 0; z-index: 1; }
.visitor-summary .heading > div { min-width: 0; }
@media (max-width: 520px) {
  .summary { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .summary b { display: block; margin: 0; }
}
</style>
