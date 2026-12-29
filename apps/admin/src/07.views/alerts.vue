<script setup lang="ts">
import type { AlertsReport, MonitoringCommand } from '@injurka/trip-contract/admin'
import { alertCooldownMinutes } from '@injurka/trip-contract/admin'
import { date } from '~/01.shared/lib/format'
import { KitNotice } from '~/02.kit'
import AlertRule from '~/04.features/monitoring/alert-rule.vue'
import { useSampleAge } from '~/04.features/monitoring/use-sample-age'

const props = defineProps<{ report: AlertsReport, pending: boolean, generatedAt?: string }>()
defineEmits<{ command: [MonitoringCommand] }>()

const { minutes, stale } = useSampleAge(() => props.report.sampledAt, () => props.generatedAt)
</script>

<template>
  <section class="card">
    <div class="heading">
      <h2>Правила уведомлений</h2>
      <small v-if="report.sampledAt">Последний снимок · {{ date(report.sampledAt) }} UTC · {{ minutes ? `${minutes} мин назад` : 'меньше минуты назад' }}</small>
      <small v-else>Снимков пока нет</small>
    </div>
    <p>
      Правила и открытые инциденты показаны на текущий момент. За выбранный период считаем открытия.
      <template v-if="report.historicalAt">
        В проверке порога можно выбрать последний снимок периода от {{ date(report.historicalAt) }} UTC.
      </template>
      <template v-else-if="report.historicalAt === null">
        За выбранный период снимков нет.
      </template>
      Сервер проверяет пороги каждую минуту. При восстановлении показателя инцидент закрывается автоматически.
    </p>
    <p class="telegram">
      <strong>Telegram {{ report.telegramReady ? 'настроен' : 'отключён на сервере' }}.</strong>
      Сообщение уходит при открытии инцидента, если канал включён для правила.
      Для каждого правила действует лимит в одну попытку за {{ alertCooldownMinutes }} мин.
    </p>
  </section>
  <KitNotice v-if="stale">
    Снимок устарел. Перед проверкой порогов обновите данные и убедитесь, что поступают новые замеры.
  </KitNotice>
  <div class="split">
    <AlertRule
      v-for="rule in report.rules" :key="rule.metric" :rule="rule" :ready="report.telegramReady"
      :pending="pending" :stale="stale" :historical-at="report.historicalAt" @command="$emit('command', $event)"
    />
  </div>
</template>

<style scoped>
.telegram { margin-top: 8px; }
.telegram strong { color: var(--ink); }
</style>
