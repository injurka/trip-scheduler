<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useTripClock } from '~/components/04.features/trip-info/composables/use-trip-clock'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'

const emit = defineEmits<{ more: [] }>()

const { plan, sections } = useModuleStore(['plan', 'sections'])
const { today } = useTripClock()
const route = useRoute()
const router = useRouter()

const target = computed(() => (route.query.day && plan.getSelectedDay) || today.value || plan.calendarDays[0])
const tickets = computed(() => sections.sections.find(s => s.type === 'bookings') ?? sections.sections.find(s => s.type === 'documents'))

function goDay() {
  const day = today.value ?? target.value

  if (day)
    void router.push({ query: { day: day.id, view: 'plan' } })
}
</script>

<template>
  <nav v-if="target" class="trip-actions" aria-label="Быстрые действия">
    <button @click="goDay">
      <Icon icon="mdi:calendar-today" />{{ today ? 'Сегодня' : 'По дням' }}
    </button>
    <button @click="router.push({ query: { section: 'map' } })">
      <Icon icon="mdi:map-outline" />Карта
    </button>
    <button v-if="tickets" @click="router.push({ query: { section: tickets.type } })">
      <Icon icon="mdi:ticket-outline" />{{ tickets.type === 'bookings' ? 'Брони' : 'Документы' }}
    </button>
    <button @click="emit('more')">
      <Icon icon="mdi:dots-horizontal" />Ещё
    </button>
  </nav>
</template>

<style scoped lang="scss">
.trip-actions {
  position: fixed;
  inset: auto 0 0;
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  padding: 6px 6px calc(6px + env(safe-area-inset-bottom));
  background: var(--bg-primary-color);
  border-top: 1px solid var(--border-secondary-color);
  box-shadow: var(--s-m);
  z-index: 20;
  button {
    display: grid;
    justify-items: center;
    align-content: center;
    min-width: 52px;
    min-height: 48px;
    border: 0;
    background: transparent;
    color: var(--fg-primary-color);
    font-size: 0.75rem;
    cursor: pointer;
    :deep(svg) {
      font-size: 22px;
    }
  }
}
</style>
