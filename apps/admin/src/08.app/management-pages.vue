<script setup lang="ts">
import type { Incident, MonitoringCommand, ReportResponse } from '@injurka/trip-contract/admin'
import type { Preferences } from '~/03.domain/preferences'
import ReportSkeleton from '~/05.modules/report-loading/report-skeleton.vue'
import { lazyReport } from './lazy-report'

defineProps<{
  page: 'settings' | 'alerts' | 'incidents'
  data?: ReportResponse
  loading: boolean
  pending: boolean
}>()
const emit = defineEmits<{ command: [command: MonitoringCommand], inspect: [target: 'events' | 'infrastructure' | 'alerts', row: Incident] }>()
function inspect(target: 'events' | 'infrastructure' | 'alerts', row: Incident) {
  emit('inspect', target, row)
}
const prefs = defineModel<Preferences>('prefs', { required: true })

const Alerts = lazyReport('alerts', () => import('~/07.views/alerts.vue'))
const Incidents = lazyReport('incidents', () => import('~/07.views/incidents.vue'))
const Settings = lazyReport('settings', () => import('~/07.views/settings.vue'))
</script>

<template>
  <Settings
    v-if="page === 'settings'" v-model:prefs="prefs" :loading="loading"
    :report="data?.kind === 'settings' ? data : undefined"
  />
  <Alerts
    v-else-if="data?.kind === 'alerts'" :report="data" :generated-at="data.freshness?.generatedAt"
    :pending="pending" @command="$emit('command', $event)"
  />
  <Incidents v-else-if="data?.kind === 'incidents'" :report="data" :pending="pending" @inspect="inspect" @command="$emit('command', $event)" />
  <ReportSkeleton v-else-if="loading" :kind="page" />
</template>
