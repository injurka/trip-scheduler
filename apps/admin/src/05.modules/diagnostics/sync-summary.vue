<script setup lang="ts">
import type { SyncReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import success from '@iconify-icons/mdi/database-check-outline'
import queue from '@iconify-icons/mdi/database-clock-outline'
import sync from '@iconify-icons/mdi/sync-alert'
import offline from '@iconify-icons/mdi/wifi-off'
import { computed } from 'vue'
import { date, num } from '~/01.shared/lib/format'
import { KitButton, Tiles } from '~/02.kit'

const props = defineProps<{ totals: SyncReport['totals'] }>()
defineEmits<{ journal: [EventFilter] }>()
const tiles = computed(() => {
  const t = props.totals
  return [
    { title: 'Точки в очереди', icon: queue, value: num(t.pending), detail: `Устройств с очередью · ${num(t.queuedDevices)}` },
    { title: 'Переходы в офлайн', icon: offline, value: num(t.offline), detail: `Возвраты в сеть · ${num(t.online)}`, color: 'blue' },
    { title: 'Сбои синхронизации', icon: sync, value: num(t.failures), detail: `Повторы · ${num(t.retries)} · Восстановления · ${num(t.recovered)}`, color: 'sand' },
    { title: 'Успешные отправки', icon: success, value: num(t.successes), detail: t.lastSyncAt ? `Последняя · ${date(t.lastSyncAt)} UTC` : 'Нет данных о последней отправке', color: 'plum' },
  ]
})
</script>

<template>
  <Tiles :items="tiles" />
  <div class="diagnostics">
    <KitButton variant="ghost" @click="$emit('journal', { source: 'client', operation: 'network.error' })">
      Ошибки сети <b>{{ num(totals.networkErrors) }}</b>
    </KitButton>
    <KitButton variant="ghost" @click="$emit('journal', { source: 'client', operation: 'offline.error' })">
      Ошибки офлайн-копий <b>{{ num(totals.storageErrors) }}</b>
    </KitButton>
    <KitButton variant="ghost" @click="$emit('journal', { source: 'client', operation: 'sync.error' })">
      Ошибки GPS <b>{{ num(totals.failures) }}</b>
    </KitButton>
    <span>Конфликты GPS <b>{{ num(totals.conflicts) }}</b></span>
  </div>
</template>

<style scoped>
.diagnostics { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; font-size: 13px; color: var(--muted); }
.diagnostics button { color: var(--accent); padding-inline: 8px; }
.diagnostics span { padding: 8px; }
.diagnostics b { color: var(--ink); }
</style>
