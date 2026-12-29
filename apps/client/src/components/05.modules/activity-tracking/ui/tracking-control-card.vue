<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { computed, ref } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDisclosure } from '~/components/01.kit/kit-disclosure'
import { KitSwitch } from '~/components/01.kit/kit-switch'
import { useToast } from '~/shared/composables/use-toast'
import { useConnectivity } from '~/shared/lib/connectivity'
import { isMobileApp } from '~/shared/lib/env'
import { useTrackingStore } from '~/shared/store/tracking.store'
import { ACTIVITY_LABELS } from '../models/constants'

const tracking = useTrackingStore()
const toast = useToast()
const { forcedOffline, isOnline } = useConnectivity()
const modePending = ref(false)
const sending = computed(() => tracking.isSyncing || tracking.nativeSyncing)
const dropped = computed(() => tracking.droppedCount + tracking.nativeDropped)
const duplicates = computed(() => tracking.duplicateCount + tracking.nativeDuplicates)
const fresh = computed(() => tracking.isRunning && tracking.hasFreshGps)
const fixAge = computed(() => Math.max(0, Math.round((tracking.statusCheckedAt - (tracking.lastFixTsUtc ?? 0)) / 1000)))
const status = computed(() => {
  if (!tracking.canToggle)
    return 'Геолокация недоступна'

  if (tracking.hasPermissionDenied)
    return 'Геолокация заблокирована'

  if (tracking.isStarting)
    return tracking.isRunning ? 'Останавливаем запись…' : 'Запускаем GPS…'

  if (!tracking.isRunning)
    return 'Запись выключена'

  if (tracking.storageError)
    return 'Ошибка сохранения GPS'

  if (tracking.pendingWrites || (fresh.value && !tracking.lastSavedTsUtc))
    return 'Сохраняем координаты…'

  return tracking.recordingLabel
})
function timestamp(ts: number) {
  return new Date(ts).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}
async function toggle() {
  try {
    await tracking.toggle(!tracking.isRunning)
  }
  catch (error) {
    if (!tracking.lastError)
      toast.error(error instanceof Error ? error.message : 'Не удалось изменить состояние записи')
  }
}
async function changeEconomy(enabled: boolean) {
  modePending.value = true

  try {
    await tracking.setRecordingMode(enabled ? 'economy' : 'standard')
  }
  catch (error) { toast.error(error instanceof Error ? error.message : 'Не удалось изменить режим записи') }
  finally { modePending.value = false }
}
async function sync() {
  const count = await tracking.syncNow()

  if (tracking.syncError || tracking.nativeSyncError)
    return

  if (count > 0)
    toast.success(`Сервер подтвердил точек — ${count}`)
}
</script>

<template>
  <section class="tracking-control-card" aria-label="Запись GPS-маршрута">
    <div class="tracking-header">
      <span class="icon-avatar" :class="{ active: fresh && !tracking.storageError }">
        <Icon icon="mdi:crosshairs-gps" width="23" />
      </span>
      <div class="heading">
        <strong role="status">{{ status }}</strong>
        <span v-if="tracking.isRunning && tracking.lastFixTsUtc">
          Последняя точка {{ fixAge < 60 ? `${fixAge} с назад` : timestamp(tracking.lastFixTsUtc) }}
        </span>
        <span v-else-if="!isMobileApp && tracking.canToggle && !tracking.hasPermissionDenied">Для записи оставьте вкладку открытой и экран включённым</span>
        <span v-else-if="isMobileApp && !tracking.isRunning">Фоновый GPS-трекинг маршрута</span>
      </div>
      <KitBtn
        v-if="tracking.canToggle"
        class="record-button"
        :disabled="tracking.isStarting"
        :variant="tracking.isRunning ? 'tonal' : 'solid'"
        :icon="tracking.isRunning ? 'mdi:stop' : 'mdi:play'"
        size="sm"
        @click="toggle"
      >
        {{ tracking.isRunning ? (tracking.lastFixTsUtc ? 'Остановить' : 'Отменить') : 'Начать' }}
      </KitBtn>
    </div>

    <div v-if="tracking.networkPolicyError" role="alert" class="warning">
      {{ tracking.networkPolicyError }}
    </div>
    <div v-if="tracking.lastError || tracking.hasPermissionDenied || tracking.storageError" class="warning" role="alert">
      {{ tracking.storageError || tracking.lastError || 'Проверьте доступ к геолокации в настройках устройства.' }}
      <KitBtn
        v-if="tracking.hasPermissionDenied && isMobileApp"
        size="xs"
        variant="tonal"
        @click="tracking.openAppSettings()"
      >
        Настройки приложения
      </KitBtn>
    </div>
    <template v-if="tracking.isRunning">
      <div class="live-values">
        <span>Дистанция <b>{{ tracking.formattedDistance }}</b></span>
        <span>Время записи <b>{{ tracking.formattedDuration }}</b></span>
      </div>
      <KitDisclosure compact label="Данные GPS" icon="mdi:crosshairs-gps">
        <dl>
          <div><dt>Скорость</dt><dd>{{ fresh && tracking.telemetry.speedKmh !== null ? `${tracking.telemetry.speedKmh} км/ч` : '—' }}</dd></div>
          <div><dt>Активность</dt><dd>{{ fresh ? ACTIVITY_LABELS[tracking.telemetry.activity] : '—' }}</dd></div>
          <div><dt>Точность</dt><dd>{{ fresh && tracking.telemetry.accuracyM !== null ? `±${tracking.telemetry.accuracyM} м` : '—' }}</dd></div>
        </dl>
      </KitDisclosure>
    </template>

    <KitDisclosure
      v-if="isMobileApp"
      compact
      label="Настройки записи"
      icon="mdi:tune-variant"
    >
      <div class="economy-switch">
        Экономия в покое
        <KitSwitch
          aria-label="Экономия в покое"
          :model-value="tracking.recordingMode === 'economy'"
          :disabled="modePending"
          @update:model-value="changeEconomy"
        />
      </div>
      <p>После двух минут покоя GPS обновляется раз в 30 секунд. При движении возвращается обычная частота.</p>
      <p v-if="tracking.batteryUsedMah != null">
        Расход всего телефона с начала записи — {{ tracking.batteryUsedMah.toFixed(1) }} мА·ч.
      </p>
    </KitDisclosure>
    <div v-if="isMobileApp && tracking.isRunning && tracking.batteryIgnored === false" class="warning">
      Android может приостанавливать запись при выключенном экране.
      <KitBtn variant="tonal" size="xs" @click="tracking.requestIgnoreBatteryOptimizations()">
        Снять ограничение батареи
      </KitBtn>
    </div>

    <div v-if="tracking.unsentCount || sending || tracking.pendingWrites || tracking.damagedRecords || forcedOffline" class="sync-bar">
      <div>
        <strong>{{ sending ? 'Отправляем точки…' : tracking.storageLabel }}</strong>
        <span v-if="forcedOffline">Отправка приостановлена до выключения офлайн-режима</span>
        <span v-else-if="!isOnline">Без сети. Отправим при подключении</span>
        <span v-if="tracking.lastSyncAt">Последняя отправка {{ timestamp(tracking.lastSyncAt) }}</span>
      </div>
      <KitBtn
        v-if="tracking.unsentCount && isOnline"
        size="sm"
        variant="tonal"
        :disabled="sending"
        icon="mdi:sync"
        @click="sync"
      >
        Отправить
      </KitBtn>
    </div>
    <span v-else-if="tracking.lastSyncAt" class="synced">Последняя отправка {{ timestamp(tracking.lastSyncAt) }}</span>
    <div v-if="tracking.syncError || tracking.nativeSyncError" class="warning" role="status">
      {{ tracking.syncError || tracking.nativeSyncError }}
    </div>
    <span v-if="dropped || duplicates" role="status">Пропущено — {{ dropped }} · Уже на сервере — {{ duplicates }}</span>
  </section>
</template>

<style scoped lang="scss">
.tracking-control-card {
  display: grid;
  gap: 12px;
  padding: var(--p-m);
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-l);
  font-size: 0.83rem;
  color: var(--fg-secondary-color);
  overflow-wrap: anywhere;
  strong,
  b,
  dd {
    color: var(--fg-primary-color);
  }
  .kit-btn {
    flex-shrink: 0;
    min-height: 40px;
  }
  .kit-btn:focus-visible {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: 3px;
  }
}
.tracking-header,
.sync-bar,
.economy-switch,
dl div {
  display: flex;
  align-items: center;
  gap: 12px;
  justify-content: space-between;
}
.heading,
.sync-bar div {
  display: grid;
  gap: 4px;
  flex: 1;
}
.heading strong {
  font-size: 1rem;
  line-height: 1.25;
}
.icon-avatar {
  display: grid;
  place-items: center;
  background: var(--bg-tertiary-color);
  width: 44px;
  height: 44px;
  border-radius: var(--r-m);
  flex-shrink: 0;
  &.active {
    color: var(--fg-success-color);
    background: var(--bg-success-color);
  }
}
.sync-bar {
  border-top: 1px solid var(--border-secondary-color);
  padding-top: 10px;
}
.live-values {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  span {
    display: grid;
    gap: 3px;
  }
  b {
    font-size: 1.2rem;
    font-variant-numeric: tabular-nums;
  }
}
.warning {
  background: var(--bg-warning-color);
  color: var(--fg-primary-color);
  border-radius: var(--r-s);
  padding: 12px;
  display: grid;
  justify-items: start;
  gap: 8px;
}
p,
dl,
.economy-switch {
  margin: 0 12px 12px;
}
dd {
  margin: 0;
}
@media (max-width: 480px) {
  .tracking-control-card {
    padding: 12px;
  }
  .tracking-header,
  .sync-bar {
    gap: 8px;
  }
  .heading span,
  .synced {
    font-size: 0.77rem;
  }
  .icon-avatar {
    display: none;
  }
  .kit-btn {
    padding-inline: 10px;
  }
}
</style>
