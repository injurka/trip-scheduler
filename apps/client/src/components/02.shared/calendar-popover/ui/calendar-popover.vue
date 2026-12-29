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

interface Props {
  initialFocusDate?: DateValue
  closeOnSelect?: boolean
  disabled?: boolean
  clearable?: boolean
  maxValue?: DateValue
  minValue?: DateValue
  isDateDisabled?: (date: DateValue) => boolean
  side?: 'top' | 'right' | 'bottom' | 'left'
  align?: 'start' | 'center' | 'end'
}
interface CalendarRange { start: DateValue | null, end: DateValue | null }

const props = withDefaults(defineProps<Props>(), {
  closeOnSelect: true,
  disabled: false,
  clearable: true,
  side: 'bottom',
  align: 'start',
})
const model = defineModel<CalendarDate | null>({ default: null })
const range = defineModel<CalendarRange | null>('range')
const isOpen = defineModel<boolean>('open', { default: false })

const isRange = computed(() => range.value !== undefined)

function closeCalendar() {
  isOpen.value = false
}
function handleUpdateValue(value: CalendarDate | CalendarRange | null) {
  if (isRange.value) {
    range.value = value && 'start' in value ? value : null

    return
  }

  model.value = value && 'calendar' in value ? value : null

  if (props.closeOnSelect)
    closeCalendar()
}
function clearDate() {
  handleUpdateValue(null)
  closeCalendar()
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
        <slot name="header" />
        <KitCalendar
          full-width
          :mode="isRange ? 'range' : 'single'"
          :initial-focus-date="props.initialFocusDate"
          :model-value="range === undefined ? model : range"
          :max-value="props.maxValue"
          :min-value="props.minValue"
          :is-date-disabled="props.isDateDisabled"
          @update:model-value="handleUpdateValue"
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
                {{ isRange ? 'Сбросить' : 'Очистить дату' }}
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
  box-sizing: border-box;
  width: min(334px, calc(100vw - 24px));
  padding: 16px;
  background-color: var(--bg-primary-color);
  border: 1px solid var(--border-secondary-color);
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
  padding-top: 8px;
  margin-top: 8px;
  border-top: 1px solid var(--border-secondary-color);
  display: flex;
  justify-content: space-between;
  align-items: center;
}
</style>
