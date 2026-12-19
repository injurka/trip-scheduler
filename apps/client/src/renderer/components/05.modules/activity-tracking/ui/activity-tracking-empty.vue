<script setup lang="ts">
import { Icon } from '@iconify/vue'

interface Props {
  selectedDays: number
  unsentCount: number
  isTrackingRunning: boolean
  isSupported: boolean
  denied: boolean
}

defineProps<Props>()
</script>

<template>
  <div class="activity-empty-state">
    <Icon icon="mdi:map-marker-path" width="32" />
    <h3>{{ selectedDays === 1 ? 'За сегодня записей нет' : `За последние ${selectedDays} дней записей нет` }}</h3>
    <p v-if="unsentCount">
      На устройстве есть точки. После отправки здесь появятся записи за выбранный период.
    </p>
    <p v-else-if="!isSupported">
      Для записи откройте приложение на устройстве с геолокацией.
    </p>
    <p v-else-if="denied">
      Разрешите доступ к геолокации, чтобы начать запись.
    </p>
    <p v-else-if="isTrackingRunning">
      История обновится после получения и отправки первых координат.
    </p>
    <p v-else>
      Начните запись маршрута или выберите другой период.
    </p>
  </div>
</template>

<style scoped lang="scss">
.activity-empty-state {
  padding: 32px 16px;
  border: 1px dashed var(--border-primary-color);
  border-radius: var(--r-l);
  text-align: center;
  color: var(--fg-secondary-color);
  h3 {
    font-size: 1rem;
    color: var(--fg-primary-color);
    margin: 8px 0;
  }
  p {
    font-size: 0.88rem;
    margin: 0;
  }
}
</style>
