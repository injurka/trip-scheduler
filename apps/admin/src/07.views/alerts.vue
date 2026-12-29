<script setup lang="ts">
import type { AlertsReport, MonitoringCommand } from '@injurka/trip-contract/admin'
import { alertCooldownMinutes } from '@injurka/trip-contract/admin'
import { date } from '~/01.shared/lib/format'
import AlertRule from '~/04.features/monitoring/alert-rule.vue'

defineProps<{ report: AlertsReport, pending: boolean }>()
defineEmits<{ command: [MonitoringCommand] }>()
</script>

<template>
  <section class="card">
    <div class="heading">
      <h2>Правила уведомлений</h2>
      <small>{{ report.sampledAt ? `Снимок ${date(report.sampledAt)} UTC` : 'За период нет снимков' }}</small>
    </div>
    <p>
      Сервер проверяет пороги каждую минуту. Когда значение достигает порога, открывается инцидент.
      При восстановлении показателя или отключении правила инцидент закроется автоматически.
    </p>
    <p class="telegram">
      <strong>Telegram {{ report.telegramReady ? 'настроен' : 'отключён на сервере' }}.</strong>
      Сообщение уходит при открытии инцидента, если канал включён для правила.
      Для каждого правила действует лимит в одну попытку за {{ alertCooldownMinutes }} мин.
    </p>
  </section>
  <div class="split">
    <AlertRule
      v-for="rule in report.rules" :key="rule.metric" :rule="rule" :ready="report.telegramReady"
      :pending="pending" @command="$emit('command', $event)"
    />
  </div>
</template>

<style scoped>
.telegram { margin-top: 8px; }
.telegram strong { color: var(--ink); }
</style>
