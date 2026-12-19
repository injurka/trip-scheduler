<script lang="ts" setup>
import type { CalendarDate, DateValue } from '@internationalized/date'
import {
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
} from 'reka-ui'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitCalendar } from '~/components/01.kit/kit-calendar'
import { useCalendarPopover } from '../composables/use-calendar-popover'

interface Props {
  disabled?: boolean
  clearable?: boolean
  maxValue?: DateValue
  minValue?: DateValue
  isDateDisabled?: (date: DateValue) => boolean
  side?: 'top' | 'right' | 'bottom' | 'left'
  align?: 'start' | 'center' | 'end'
}

const props = withDefaults(defineProps<Props>(), {
  disabled: false,
  clearable: true,
  side: 'bottom',
  align: 'start',
})

const model = defineModel<CalendarDate | null>({ required: true })
const { isOpen, handleDateSelect, closeCalendar } = useCalendarPopover()

function handleUpdateValue(value: CalendarDate | null) {
  handleDateSelect(value, (v) => {
    model.value = v
  })
}

function clearDate() {
  handleUpdateValue(null)
}
</script>

<template>
  <PopoverRoot v-model:open="isOpen">
    <PopoverTrigger
      as-child
      class="date-picker-trigger"
      :disabled="disabled"
    >
      <slot name="trigger" />
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        :side="props.side"
        :align="props.align"
        class="date-picker-content"
        :avoid-collisions="true"
        :collision-padding="12"
        :side-offset="6"
      >
        <KitCalendar
          :model-value="model"
          :max-value="props.maxValue"
          :min-value="props.minValue"
          :is-date-disabled="props.isDateDisabled"
          @update:model-value="value => handleUpdateValue(value && 'calendar' in value ? value : null)"
        >
          <template #footer>
            <div v-if="props.clearable || $slots.footer" class="calendar-footer">
              <slot name="footer" :close="closeCalendar" />
              <KitBtn
                v-if="props.clearable"
                variant="text"
                size="sm"
                @click="clearDate"
              >
                Очистить дату
              </KitBtn>
            </div>
          </template>
        </KitCalendar>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped lang="scss">
:global(.date-picker-content) {
  z-index: 2005;
  max-height: var(--reka-popover-content-available-height, calc(100dvh - 24px));
  overflow-y: auto;
  overscroll-behavior: contain;
  border-radius: var(--r-m);
  box-shadow: var(--s-l);
  outline: none;
}

.date-picker-trigger {
  cursor: pointer;
}

.calendar-footer {
  padding: 8px 8px 0;
  margin-top: 8px;
  border-top: 1px solid var(--border-secondary-color);
  display: flex;
  justify-content: space-between;
  align-items: center;
}
</style>
