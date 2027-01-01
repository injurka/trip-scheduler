<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { DropdownMenuItem } from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { useDataTimestamp } from '~/shared/composables/use-data-timestamp'
import { useConnectivity } from '~/shared/lib/connectivity'

interface Props {
  savedTrip?: boolean
  refreshing?: boolean
  savedAt?: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ refresh: [], cancel: [] }>()

const { isOnline, forcedOffline, setForcedOffline } = useConnectivity()
const { lastDataTimestamp } = useDataTimestamp()

const isOpen = ref(false)

const reason = computed(() => {
  if (!isOnline.value)
    return forcedOffline.value ? 'Офлайн-режим включён' : 'Нет подключения к сети'

  return props.refreshing ? 'Проверяем обновления маршрута' : 'Актуальность маршрута не подтверждена'
})
const formattedDate = computed(() => {
  const timestamp = props.savedTrip ? props.savedAt : lastDataTimestamp.value

  if (!timestamp)
    return null

  return new Date(timestamp).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
})

watch([isOnline, () => props.savedTrip], () => {
  isOpen.value = false
})

function goOnline() {
  isOpen.value = false
  setForcedOffline(false)
}
</script>

<template>
  <div
    v-if="!isOnline || savedTrip"
    class="offline-status"
    role="status"
    aria-live="polite"
  >
    <KitDropdown v-model:open="isOpen" align="center" content-class="offline-status-menu">
      <template #trigger>
        <button class="offline-status-trigger" type="button" :aria-label="`${reason}. Показать подробности`">
          <Icon
            v-if="isOnline && refreshing"
            icon="mdi:sync"
            class="sync-icon"
            aria-hidden="true"
          />
          <Icon v-else icon="mdi:cloud-off-outline" aria-hidden="true" />
          <span>{{ isOnline ? 'Копия' : 'Офлайн' }}</span>
          <Icon class="offline-status-chevron" icon="mdi:chevron-down" aria-hidden="true" />
        </button>
      </template>

      <div class="offline-status-details">
        <p class="offline-status-title">
          {{ reason }}
        </p>
        <p v-if="savedTrip">
          Открыта сохранённая копия. До получения данных с сервера маршрут доступен только для чтения.
        </p>
        <p v-else>
          Режим чтения. Доступны сохранённые на устройстве данные.
        </p>
        <p class="offline-status-updated">
          {{ formattedDate ? `Последнее обновление: ${formattedDate}` : 'Показаны данные из кеша' }}
        </p>
      </div>
      <DropdownMenuItem
        v-if="isOnline && savedTrip"
        class="kit-dropdown-item kit-dropdown-item--md"
        @select="refreshing ? emit('cancel') : emit('refresh')"
      >
        <Icon :icon="refreshing ? 'mdi:stop-circle-outline' : 'mdi:sync'" aria-hidden="true" />
        <span>{{ refreshing ? 'Остановить проверку' : 'Обновить маршрут' }}</span>
      </DropdownMenuItem>
      <DropdownMenuItem
        v-if="forcedOffline"
        class="kit-dropdown-item kit-dropdown-item--md"
        @select="goOnline"
      >
        <Icon icon="mdi:cloud-check-outline" aria-hidden="true" />
        <span>Выключить офлайн-режим</span>
      </DropdownMenuItem>
    </KitDropdown>
  </div>
</template>

<style scoped lang="scss">
@media (prefers-reduced-motion: no-preference) {
  .sync-icon {
    animation: sync 1.5s linear infinite;
  }
}

@keyframes sync {
  to {
    transform: rotate(360deg);
  }
}

.offline-status {
  display: flex;
  justify-content: center;
  align-items: center;
  min-width: 0;
  max-width: 100%;
}

.offline-status-trigger {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 32px;
  min-width: 44px;
  max-width: 100%;
  padding: 0 10px;
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-full, 24px);
  background: var(--bg-warning-color);
  color: var(--fg-primary-color);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;

  // Сохраняем удобную область нажатия вокруг компактного бейджа.
  &::before {
    content: '';
    position: absolute;
    inset: -7px 0;
  }

  > .iconify {
    flex-shrink: 0;
    color: var(--fg-warning-color);
    width: 18px;
    height: 18px;
  }

  &:focus-visible {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: 2px;
  }

  @media (max-width: 360px) {
    gap: 4px;
    padding: 0 8px;

    .offline-status-chevron {
      display: none;
    }
  }
}

.offline-status-details {
  padding: 10px;
  color: var(--fg-secondary-color);
  font-size: 0.875rem;
  line-height: 1.5;

  p {
    margin: 0;
  }

  p + p {
    margin-top: 8px;
  }

  .offline-status-title {
    font-weight: 600;
    color: var(--fg-primary-color);
  }

  .offline-status-updated {
    font-size: 0.8rem;
  }
}
</style>

<style lang="scss">
.offline-status-menu {
  width: 288px;
  max-width: calc(100vw - 24px);
}
</style>
