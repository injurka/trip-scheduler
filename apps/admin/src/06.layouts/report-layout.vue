<script setup lang="ts">
import type { Period, ReportFreshness } from '@injurka/trip-contract/admin'
import type { Preferences } from '~/03.domain/preferences'
import { KitButton, KitNotice } from '~/02.kit'
import ReportToolbar from '~/04.features/report-controls/report-toolbar.vue'

defineProps<{
  settings: boolean
  title: string
  days: Period
  custom: boolean
  loading: boolean
  updated: string
  error: string
  persisted: boolean
  freshness?: ReportFreshness
}>()
defineEmits<{ period: [days: number], refresh: [] }>()
const prefs = defineModel<Preferences>('prefs', { required: true })
</script>

<template>
  <ReportToolbar
    v-model:live="prefs.autoRefresh" :days="days" :seconds="prefs.seconds" :custom="custom" :title="title"
    :settings="settings" :loading="loading" :failed="!!error" :updated="updated" :freshness="freshness"
    @period="$emit('period', $event)" @refresh="$emit('refresh')"
  />
  <slot name="tools" />
  <KitNotice v-if="!persisted">
    Браузер заблокировал сохранение настроек. Они доступны до выхода.
  </KitNotice>
  <KitNotice v-if="error" role="alert">
    {{ error }} {{ updated ? 'Показаны данные последнего успешного обновления.' : '' }}
    <template #action>
      <KitButton @click="$emit('refresh')">
        Повторить
      </KitButton>
    </template>
  </KitNotice>
  <KitNotice v-if="!settings && freshness && !freshness.enabled">
    Сбор событий отключён. В отчётах доступна только ранее сохранённая активность.
  </KitNotice>
  <KitNotice v-else-if="!settings && freshness?.lastReceivedAt === null">
    Сбор включён. В хранилище пока нет событий ни за один период.
  </KitNotice>
  <slot />
</template>
