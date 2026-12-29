<script setup lang="ts">
import type { CalendarDate } from '@internationalized/date'
import type { DateRange } from '../../models/types'
import { getLocalTimeZone } from '@internationalized/date'
import { useDateFormat } from '@vueuse/core'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { CalendarPopover } from '~/components/02.shared/calendar-popover'

interface IProps {
  transparent?: boolean
}

defineProps<IProps>()

const dateRange = defineModel<DateRange>('dateRange', { required: true })

const isDateFilterOpen = ref(false)

const formattedDateRange = computed(() => {
  const { start, end } = dateRange.value

  if (!start || !end)
    return 'Даты: Все'

  const formatDate = (d: CalendarDate) => useDateFormat(d.toDate(getLocalTimeZone()), 'D MMM', { locales: 'ru-RU' }).value

  return `${formatDate(start)} - ${formatDate(end)}`
})

function resetDateFilter() {
  dateRange.value = { start: null, end: null }
  isDateFilterOpen.value = false
}
</script>

<template>
  <div class="activity-filters">
    <CalendarPopover
      v-model:range="dateRange"
      v-model:open="isDateFilterOpen"

      :clearable="false"
    >
      <template #trigger>
        <KitBtn
          :variant="transparent ? 'solid' : 'outlined'"
          color="secondary"
          icon="mdi:calendar-range"
          :class="{ 'active': isDateFilterOpen || (dateRange.start && dateRange.end), 'is-glass': transparent }"
        >
          {{ formattedDateRange }}
        </KitBtn>
      </template>
      <template #footer>
        <KitBtn variant="text" size="sm" @click="resetDateFilter">
          Сбросить
        </KitBtn>
        <KitBtn size="sm" @click="isDateFilterOpen = false">
          Готово
        </KitBtn>
      </template>
    </CalendarPopover>
  </div>
</template>

<style scoped lang="scss">
.activity-filters {
  position: relative;
  z-index: 20;
}

.is-glass {
  background-color: rgba(var(--bg-secondary-color-rgb), 0.85) !important;
  backdrop-filter: blur(8px);
  border-color: rgba(var(--border-secondary-color-rgb), 0.5);
  box-shadow: var(--s-s);

  &:hover {
    background-color: rgba(var(--bg-secondary-color-rgb), 0.95) !important;
  }
}
</style>
