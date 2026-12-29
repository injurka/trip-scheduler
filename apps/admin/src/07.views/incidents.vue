<script setup lang="ts">
import type { IncidentsReport, MonitoringCommand } from '@injurka/trip-contract/admin'
import { num } from '~/01.shared/lib/format'
import { KitNotice, Tiles } from '~/02.kit'
import IncidentList from '~/05.modules/monitoring/incident-list.vue'

defineProps<{ report: IncidentsReport, pending: boolean }>()
defineEmits<{ command: [MonitoringCommand] }>()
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
  <IncidentList :report="report" :pending="pending" @command="$emit('command', $event)" />
  <p class="note">
    В журнале показан порог на момент открытия и текущий статус инцидента.
    При ручном закрытии сервер ждёт восстановления показателя, прежде чем открыть инцидент повторно.
  </p>
</template>
