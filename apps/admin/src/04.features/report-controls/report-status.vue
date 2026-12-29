<script setup lang="ts">
import type { ReportFreshness } from '@injurka/trip-contract/admin'
import info from '@iconify-icons/mdi/information-outline'
import { Icon } from '@iconify/vue'
import { computed, ref } from 'vue'
import { date } from '~/01.shared/lib/format'
import { KitDialog } from '~/02.kit'
import { quiet } from '~/03.domain/reports/coverage'

const props = defineProps<{ updated: string, loading: boolean, failed: boolean, freshness?: ReportFreshness }>()
const open = ref(false)
const warning = computed(() => props.failed || quiet(props.freshness) || props.freshness?.enabled === false || props.freshness?.lastReceivedAt === null)
const label = computed(() => {
  if (props.loading)
    return 'Обновление…'
  if (props.failed)
    return props.updated ? `Данные на ${props.updated} UTC` : 'Нет связи с отчётом'
  return props.updated ? `Обновлено в ${props.updated} UTC` : 'Время в UTC'
})
</script>

<template>
  <div class="status">
    <button
      type="button" aria-live="polite" class="stamp" :class="{ syncing: loading, current: updated && !warning, warning }"
      :disabled="!updated" aria-haspopup="dialog" @click="open = true"
    >
      {{ label }}
      <Icon v-if="updated" :icon="info" />
    </button>
    <span v-if="freshness?.lastReceivedAt" class="last">Последнее событие · {{ date(freshness.lastReceivedAt) }} UTC</span>
    <KitDialog v-if="open" title="Актуальность данных" @close="open = false">
      <dl>
        <dt>Последний успешный ответ API</dt>
        <dd>{{ freshness ? date(freshness.generatedAt) : updated }} UTC</dd>
        <template v-if="freshness">
          <dt>Сбор событий</dt>
          <dd>{{ freshness.enabled ? 'Включён' : 'Отключён' }}</dd>
          <dt>Последнее принятое событие</dt>
          <dd>{{ freshness.lastReceivedAt ? `${date(freshness.lastReceivedAt)} UTC` : 'Событий пока нет' }}</dd>
        </template>
      </dl>
      <p v-if="quiet(freshness)">
        Больше часа без новых событий. Это бывает при низкой активности или задержке сбора.
      </p>
      <p v-if="failed" class="danger">
        Обновить отчёт не удалось. На экране остались предыдущие данные.
      </p>
      <p>Показано время приёма по всему приложению без учёта фильтров. События с устройств без сети могут поступать позже.</p>
    </KitDialog>
  </div>
</template>

<style scoped>
.status { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 14px; min-width: 0; font-size: 12px; color: var(--muted); }
.stamp { min-height: 26px; border-radius: 6px; gap: 6px; }
.stamp:not(:disabled):hover { color: var(--link); }
.stamp svg { font-size: 15px; }
.stamp::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--fg-tertiary-color); flex: none; }
.current::before { background: var(--success); }
.warning::before { background: var(--sand); }
.syncing::before { background: var(--blue); animation: pulse 1.2s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: .35; } }
dt { color: var(--muted); font-size: 13px; }
dd { margin-block: 4px 16px; }
p + p { margin-top: 12px; }
@container (width < 1080px) {
  .last { display: none; }
}
@container (width < 365px) {
  .stamp { font-size: 11px; gap: 4px; }
  .stamp svg { display: none; }
}
</style>
