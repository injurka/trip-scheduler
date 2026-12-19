<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useFileDialog } from '@vueuse/core'
import { KitBottomSheet } from '~/components/01.kit/kit-bottom-sheet'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { waitForDialogHistory } from '~/components/01.kit/kit-dialog-with-close/composables/use-dialog-history'
import { useQuickExpense } from '~/components/04.features/trip-info/composables/use-quick-expense'
import { useTripClock } from '~/components/04.features/trip-info/composables/use-trip-clock'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import { useTripPermissions } from '~/components/04.features/trip-info/composables/use-trip-permissions'

const emit = defineEmits<{ more: [] }>()

const { plan, ui, sections, memories } = useModuleStore(['plan', 'ui', 'sections', 'memories'])
const { today, tripClock } = useTripClock()
const { available, openExpense } = useQuickExpense()
const { canEdit } = useTripPermissions()
const route = useRoute()
const router = useRouter()
const { open, onChange, reset } = useFileDialog({ multiple: true, accept: 'image/*,video/*' })

const adding = ref(false)
let uploadTrip: string | null = null

const target = computed(() => (route.query.day && plan.getSelectedDay) || today.value || plan.calendarDays[0])
const tickets = computed(() => sections.sections.find(s => s.type === 'bookings') ?? sections.sections.find(s => s.type === 'documents'))

function goDay() {
  const day = today.value ?? target.value

  if (day)
    void router.push({ query: { day: day.id, view: 'plan' } })
}
function choosePhotos() {
  uploadTrip = plan.currentTripId
  open()
}
function expenseDate() {
  return route.query.day ? target.value?.date?.slice(0, 10) : today.value?.date?.slice(0, 10) ?? tripClock.value.date
}
function finishAction(action: 'note' | 'activity' | 'photo', files?: File[]) {
  if (action === 'photo') {
    if (files?.length)
      memories.enqueueFilesForUpload(files)
  }
  else {
    ui.quickAction = action
  }
}
async function add(action: 'note' | 'activity' | 'photo' | 'expense', files?: File[]) {
  const day = target.value
  adding.value = false
  await waitForDialogHistory()

  if (!day || !canEdit.value || !plan.days.includes(day))
    return

  if (action === 'expense') {
    openExpense(undefined, expenseDate())

    return
  }

  ui.setInteractionMode('edit')
  const view = action === 'activity' ? 'plan' : 'memories'
  await router.push({ query: { day: day.id, view } })

  if (plan.currentDayId !== day.id)
    return

  ui.setActiveView(view)

  finishAction(action, files)
}

onChange((files) => {
  if (files?.length && uploadTrip === plan.currentTripId)
    void add('photo', Array.from(files))

  reset()
})
</script>

<template>
  <nav v-if="target" class="trip-actions" aria-label="Быстрые действия">
    <button @click="goDay">
      <Icon icon="mdi:calendar-today" />{{ today ? 'Сегодня' : 'По дням' }}
    </button>
    <button @click="router.push({ query: { section: 'map' } })">
      <Icon icon="mdi:map-outline" />Карта
    </button>
    <button
      v-if="canEdit"
      class="plus"
      aria-label="Добавить"
      @click="adding = true"
    >
      <Icon icon="mdi:plus" />
    </button>
    <button v-if="tickets" @click="router.push({ query: { section: tickets.type } })">
      <Icon icon="mdi:ticket-outline" />{{ tickets.type === 'bookings' ? 'Брони' : 'Документы' }}
    </button>
    <button @click="emit('more')">
      <Icon icon="mdi:dots-horizontal" />Ещё
    </button>
  </nav>

  <KitBottomSheet v-if="target" v-model="adding" title="Добавить">
    <div class="create-actions">
      <strong>{{ target.title }}</strong>
      <KitBtn
        v-if="available"
        variant="tonal"
        icon="mdi:cash-plus"
        @click="add('expense')"
      >
        Расход
      </KitBtn>
      <KitBtn
        v-if="target.date"
        variant="tonal"
        icon="mdi:note-plus-outline"
        @click="add('note')"
      >
        Заметку в воспоминания
      </KitBtn>
      <KitBtn
        v-if="target.date"
        variant="tonal"
        icon="mdi:camera-outline"
        @click="choosePhotos"
      >
        Фото или видео
      </KitBtn>
      <KitBtn
        variant="tonal"
        icon="mdi:calendar-plus"
        :disabled="plan.hasDraftForDay"
        @click="add('activity')"
      >
        Активность
      </KitBtn>
    </div>
  </KitBottomSheet>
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
  .plus {
    border-radius: var(--r-full);
    min-width: 48px;
    color: var(--bg-primary-color);
    background-color: var(--fg-accent-color);
  }
}
.create-actions {
  display: grid;
  gap: 10px;
  padding: 12px;
}
</style>
