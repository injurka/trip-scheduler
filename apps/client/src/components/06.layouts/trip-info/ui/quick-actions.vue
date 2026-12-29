<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { KitSkeleton } from '~/components/01.kit/kit-skeleton'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'

interface Props {
  loading: boolean
  activeId: string
  hasDays: boolean
  today: boolean
  expanded: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{ more: [], select: [id: string] }>()
const { sections } = useModuleStore(['sections'])

const actions = computed(() => {
  const tickets = sections.sections.find(s => s.type === 'bookings') ?? sections.sections.find(s => s.type === 'documents')
  const items = [{ id: 'overview', icon: 'mdi:view-dashboard-outline', label: 'Обзор' }]

  if (props.hasDays)
    items.push({ id: 'daily-route', icon: 'mdi:calendar-today', label: props.today ? 'Сегодня' : 'Дни' })

  items.push({ id: 'trip-map', icon: 'mdi:map-outline', label: 'Карта' })

  if (tickets) {
    const bookings = tickets.type === 'bookings'
    items.push({
      id: tickets.id,
      icon: bookings ? 'mdi:ticket-outline' : 'mdi:file-document-outline',
      label: bookings ? 'Брони' : 'Документы',
    })
  }

  return items
})
const moreActive = computed(() => !actions.value.some(item => item.id === props.activeId))
</script>

<template>
  <div v-if="loading" class="trip-actions" aria-hidden="true">
    <div v-for="i in 5" :key="i" class="action-placeholder">
      <KitSkeleton width="22px" height="22px" border-radius="7px" />
      <KitSkeleton width="38px" height="10px" />
    </div>
  </div>
  <nav v-else class="trip-actions" aria-label="Разделы путешествия">
    <button
      v-for="item in actions"
      :key="item.id"
      type="button"
      :aria-current="activeId === item.id ? 'page' : undefined"
      @click="emit('select', item.id)"
    >
      <span><Icon :icon="item.icon" /></span>{{ item.label }}
    </button>
    <button
      type="button"
      aria-haspopup="dialog"
      :aria-expanded="expanded"
      :aria-current="moreActive ? 'page' : undefined"
      @click="emit('more')"
    >
      <span><Icon icon="mdi:dots-horizontal" /></span>Ещё
    </button>
  </nav>
</template>

<style scoped lang="scss">
.trip-actions {
  position: fixed;
  inset: auto 0 0;
  display: flex;
  padding: 6px max(4px, var(--safe-area-inset-right)) calc(6px + var(--safe-area-inset-bottom))
    max(4px, var(--safe-area-inset-left));
  background: var(--bg-primary-color);
  border-top: 1px solid var(--border-secondary-color);
  box-shadow: var(--s-m);
  z-index: 20;

  .action-placeholder {
    display: grid;
    flex: 1;
    justify-items: center;
    align-content: center;
    gap: 6px;
    height: 48px;
  }

  button {
    flex: 1 1 auto;
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 2px;
    min-width: 44px;
    min-height: 48px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--fg-secondary-color);
    font-size: clamp(0.6875rem, 3.2vw, 0.75rem);
    cursor: pointer;

    span {
      display: grid;
      place-items: center;
      width: 44px;
      height: 28px;
      border-radius: var(--r-full);
      font-size: 22px;
    }

    &[aria-current],
    &:active {
      color: var(--fg-accent-color);
      font-weight: 600;

      span {
        background: color-mix(in srgb, currentColor 12%, transparent);
      }
    }
  }
}
</style>
