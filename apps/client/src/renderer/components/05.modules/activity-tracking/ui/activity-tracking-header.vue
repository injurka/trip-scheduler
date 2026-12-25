<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { SUMMARY_DAYS_OPTIONS } from '../models/constants'

interface Props {
  isLoading?: boolean
  isRefreshing?: boolean
  selectedDays?: number
}

const props = withDefaults(defineProps<Props>(), {
  isLoading: false,
  isRefreshing: false,
  selectedDays: 14,
})

const emit = defineEmits<{
  (e: 'refresh'): void
  (e: 'selectDays', days: number): void
  (e: 'openMemories'): void
}>()
</script>

<template>
  <header class="activity-tracking-header">
    <div class="history-heading">
      <h2>История</h2>
      <KitBtn
        variant="tonal"
        size="sm"
        icon="mdi:map-search-outline"
        class="map-link"
        @click="emit('openMemories')"
      >
        Карта дня
      </KitBtn>
    </div>
    <div class="header-actions">
      <div class="days-selector" role="group" aria-label="Период истории">
        <KitBtn
          v-for="opt in SUMMARY_DAYS_OPTIONS"
          :key="opt.value"
          :aria-pressed="props.selectedDays === opt.value"
          size="xs"
          :variant="props.selectedDays === opt.value ? 'solid' : 'tonal'"
          :color="props.selectedDays === opt.value ? 'primary' : 'secondary'"
          @click="emit('selectDays', opt.value)"
        >
          {{ opt.label }}
        </KitBtn>
      </div>

      <div class="right-actions">
        <KitBtn
          variant="tonal"
          size="xs"
          class="refresh-btn"
          :disabled="props.isLoading || props.isRefreshing"
          data-kit-tooltip="Обновить"
          aria-label="Обновить"
          @click="emit('refresh')"
        >
          <Icon icon="mdi:refresh" width="18" :class="{ 'spin-icon': props.isLoading || props.isRefreshing }" />
        </KitBtn>
      </div>
    </div>
  </header>
</template>

<style scoped lang="scss">
.activity-tracking-header {
  display: grid;
  gap: 10px;
}
.history-heading,
.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  justify-content: space-between;
}
h2 {
  font-size: 1.1rem;
  margin: 0;
}
.days-selector {
  display: flex;
  gap: 3px;
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
  padding: 3px;
  min-width: 0;
  .kit-btn {
    min-width: 0;
    padding: 0 15px;
    font-size: 0.84rem;
    height: 34px;
    box-shadow: none;
    white-space: nowrap;
  }
}
.kit-btn:focus-visible {
  outline: 2px solid var(--fg-accent-color);
  outline-offset: 2px;
}
.refresh-btn {
  width: 40px;
  height: 40px;
}
@media (max-width: 560px) {
  .days-selector {
    flex: 1;
    .kit-btn {
      flex: 1;
      padding: 0 2px;
      font-size: clamp(0.69rem, 3.2vw, 0.82rem);
    }
  }
}
.spin-icon {
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
