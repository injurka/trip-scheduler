<script setup lang="ts">
import type { InfrastructureReport, MonitoringCommand } from '@injurka/trip-contract/admin'
import { alertWindowMinutes } from '@injurka/trip-contract/admin'
import { date } from '~/01.shared/lib/format'
import { KitEmptyState, KitExpand } from '~/02.kit'
import DatabaseTables from '~/05.modules/monitoring/database-tables.vue'
import ResourceSummary from '~/05.modules/monitoring/resource-summary.vue'
import ResourceTrend from '~/05.modules/monitoring/resource-trend.vue'

defineProps<{ report: InfrastructureReport, pending?: boolean }>()
defineEmits<{ command: [MonitoringCommand] }>()
</script>

<template>
  <template v-if="report.latest">
    <p class="note">
      Снимок {{ date(report.latest.sampledAt) }} UTC. Ресурсы показаны для одного процесса API.
      Частота запросов, задержки API, ошибки и потери телеметрии рассчитаны за {{ alertWindowMinutes }} мин.
    </p>
    <ResourceSummary :sample="report.latest" :trend="report.trend">
      <section class="card">
        <h2>Динамика ресурсов</h2>
        <KitExpand title="Динамика ресурсов">
          <ResourceTrend :report="report" />
        </KitExpand>
      </section>
    </ResourceSummary>
  </template>
  <KitEmptyState v-else class="card">
    За период нет снимков инфраструктуры. Сервер сохраняет их раз в минуту.
  </KitEmptyState>
  <DatabaseTables :report="report" />
  <p class="note">
    Размер диска относится к файловой системе API. Объём файлов в квотах учитывает данные пользователей.
    Длительность операций БД включает ожидание соединения. Учитываются вызовы с измерением времени на сервере.
  </p>
</template>

<style scoped>
h2 { margin: 0 42px -26px 0; }
</style>
