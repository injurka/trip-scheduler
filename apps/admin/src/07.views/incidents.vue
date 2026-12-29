<script setup lang="ts">
import type { Incident, IncidentsReport, MonitoringCommand } from '@injurka/trip-contract/admin'
import { num } from '~/01.shared/lib/format'
import { KitNotice, Tiles } from '~/02.kit'
import ActionHistory from '~/05.modules/monitoring/action-history.vue'
import IncidentList from '~/05.modules/monitoring/incident-list.vue'

defineProps<{ report: IncidentsReport, pending: boolean }>()
defineEmits<{ command: [MonitoringCommand], inspect: [target: 'events' | 'infrastructure' | 'alerts', row: Incident] }>()
</script>

<template>
  <Tiles
    :items="[
      { title: 'Всего', value: num(report.active + report.closed), detail: 'Активны в выбранный период' },
      { title: 'Открыто', value: num(report.active), detail: 'Требуют внимания', color: 'sand' },
      { title: 'Закрыто', value: num(report.closed), detail: 'Вручную или автоматически', color: 'blue' },
      { title: 'Сбои Telegram', value: num(report.failed), detail: 'Без повторной отправки', color: 'plum' },
    ]"
  />
  <KitNotice v-if="report.more">
    В списке доступны последние {{ num(report.items.length) }} записей. Сократите период, чтобы увидеть более ранние инциденты.
  </KitNotice>
  <IncidentList :report="report" :pending="pending" @command="$emit('command', $event)" @inspect="(target, row) => $emit('inspect', target, row)" />
  <p class="note">
    В журнале показан порог на момент открытия и текущий статус инцидента.
    При ручном закрытии сервер ждёт восстановления показателя, прежде чем открыть инцидент повторно.
    При недостатке данных время последнего превышения остаётся прежним.
  </p>
  <ActionHistory v-if="report.history" :items="report.history" :more="report.moreHistory" />
</template>
