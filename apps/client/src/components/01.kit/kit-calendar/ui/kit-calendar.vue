<script setup lang="ts">
import type { CalendarDate, DateValue } from '@internationalized/date'
import type { DateRange as CalendarRange } from 'reka-ui'
import { Icon } from '@iconify/vue'
import { getLocalTimeZone, toCalendarDate, today } from '@internationalized/date'
import {
  CalendarCell,
  CalendarCellTrigger,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHead,
  CalendarGridRow,
  CalendarHeadCell,
  CalendarHeader,
  CalendarHeading,
  CalendarNext,
  CalendarPrev,
  CalendarRoot,
  RangeCalendarCell,
  RangeCalendarCellTrigger,
  RangeCalendarGrid,
  RangeCalendarGridBody,
  RangeCalendarGridHead,
  RangeCalendarGridRow,
  RangeCalendarHeadCell,
  RangeCalendarHeader,
  RangeCalendarHeading,
  RangeCalendarNext,
  RangeCalendarPrev,
  RangeCalendarRoot,
} from 'reka-ui'
import { computed, nextTick, ref, shallowRef, watch } from 'vue'

interface DateRange {
  start: DateValue | null
  end: DateValue | null
}
interface Props {
  mode?: 'single' | 'range'
  fullWidth?: boolean
  initialFocusDate?: DateValue
  maxValue?: DateValue
  minValue?: DateValue
  isDateDisabled?: (date: DateValue) => boolean
}

const props = withDefaults(defineProps<Props>(), { mode: 'single' })
const model = defineModel<CalendarDate | DateRange | null>({ required: true })

const months = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
const view = ref<'days' | 'months' | 'years'>('days')
const heading = ref<HTMLButtonElement>()
const selected = model.value
const cursor = shallowRef<DateValue>(props.initialFocusDate ?? (selected && 'start' in selected ? selected.start : selected) ?? today(getLocalTimeZone()))
const year = ref(cursor.value.year)

const calendar = computed(() => props.mode === 'range'
  ? {
      Cell: RangeCalendarCell,
      CellTrigger: RangeCalendarCellTrigger,
      Grid: RangeCalendarGrid,
      GridBody: RangeCalendarGridBody,
      GridHead: RangeCalendarGridHead,
      GridRow: RangeCalendarGridRow,
      HeadCell: RangeCalendarHeadCell,
      Header: RangeCalendarHeader,
      Heading: RangeCalendarHeading,
      Next: RangeCalendarNext,
      Prev: RangeCalendarPrev,
      Root: RangeCalendarRoot,
    }
  : {
      Cell: CalendarCell,
      CellTrigger: CalendarCellTrigger,
      Grid: CalendarGrid,
      GridBody: CalendarGridBody,
      GridHead: CalendarGridHead,
      GridRow: CalendarGridRow,
      HeadCell: CalendarHeadCell,
      Header: CalendarHeader,
      Heading: CalendarHeading,
      Next: CalendarNext,
      Prev: CalendarPrev,
      Root: CalendarRoot,
    })
const calendarBindings = computed(() => {
  const value = model.value

  if (props.mode === 'range') {
    const range = value && 'start' in value ? value : null

    return {
      'modelValue': range ? { start: range.start ?? undefined, end: range.end ?? undefined } : null,
      'onUpdate:modelValue': (dates: CalendarRange | null) => {
        model.value = dates
          ? {
              start: dates.start ? toCalendarDate(dates.start) : null,
              end: dates.end ? toCalendarDate(dates.end) : null,
            }
          : null
      },
    }
  }

  return {
    'modelValue': value && 'calendar' in value ? value : undefined,
    'onUpdate:modelValue': (date: DateValue | undefined) => {
      model.value = date ? toCalendarDate(date) : null
    },
  }
})
const firstYear = computed(() => Math.floor((year.value - 1) / 12) * 12 + 1)
const pickingYears = computed(() => view.value === 'years')

watch(() => props.initialFocusDate, (date) => {
  if (date)
    cursor.value = date
})

function yearAvailable(y: number) {
  return y >= (props.minValue?.year ?? 1) && y <= (props.maxValue?.year ?? 9999)
}
function available(y: number, month?: number) {
  const { minValue: min, maxValue: max } = props

  if (!yearAvailable(y))
    return false

  if (!month)
    return true

  return (min?.year !== y || month >= min.month)
    && (max?.year !== y || month <= max.month)
}
function canPage(step: number) {
  return pickingYears.value
    ? available(firstYear.value + (step < 0 ? -1 : 12))
    : available(year.value + step)
}
function zoomOut() {
  if (view.value === 'days') {
    year.value = cursor.value.year
    view.value = 'months'
  }
  else {
    view.value = 'years'
  }
}
async function choose(index: number) {
  if (pickingYears.value) {
    year.value = firstYear.value + index
    view.value = 'months'
  }
  else {
    const date = cursor.value.set({ year: year.value, month: index + 1, day: 1 })
    cursor.value = props.minValue && date.compare(props.minValue) < 0 ? props.minValue : date
    view.value = 'days'
  }

  await nextTick()
  heading.value?.focus()
}
</script>

<template>
  <calendar.Root
    v-slot="{ weekDays, grid }"
    v-bind="calendarBindings"
    v-model:placeholder="cursor"
    class="calendar"
    :class="{ 'is-single': mode === 'single', 'is-full-width': fullWidth }"
    fixed-weeks
    locale="ru-RU"
    :max-value="props.maxValue"
    :min-value="props.minValue"
    :is-date-disabled="props.isDateDisabled"
  >
    <calendar.Header class="calendarHeader">
      <calendar.Prev v-if="view === 'days'" class="calendarNavButton">
        <Icon icon="mdi:chevron-left" class="icon" />
      </calendar.Prev>
      <button
        v-else
        type="button"
        class="calendarNavButton"
        :disabled="!canPage(-1)"
        :aria-label="pickingYears ? 'Предыдущие 12 лет' : 'Предыдущий год'"
        @click="year -= pickingYears ? 12 : 1"
      >
        <Icon icon="mdi:chevron-left" class="icon" />
      </button>
      <button
        ref="heading"
        type="button"
        class="calendarHeading"
        :disabled="pickingYears"
        :aria-label="pickingYears ? undefined : view === 'days' ? 'Выбрать месяц' : 'Выбрать год'"
        data-kit-tooltip
        @click="zoomOut"
      >
        <calendar.Heading v-if="view === 'days'" as="span" />
        <span v-else-if="pickingYears">{{ firstYear }} – {{ firstYear + 11 }}</span>
        <span v-else>{{ year }}</span>
      </button>
      <calendar.Next v-if="view === 'days'" class="calendarNavButton">
        <Icon icon="mdi:chevron-right" class="icon" />
      </calendar.Next>
      <button
        v-else
        type="button"
        class="calendarNavButton"
        :disabled="!canPage(1)"
        :aria-label="pickingYears ? 'Следующие 12 лет' : 'Следующий год'"
        @click="year += pickingYears ? 12 : 1"
      >
        <Icon icon="mdi:chevron-right" class="icon" />
      </button>
    </calendar.Header>

    <div v-if="view !== 'days'" class="periodGrid">
      <button
        v-for="(month, index) in months"
        :key="index"
        type="button"
        :disabled="pickingYears ? !available(firstYear + index) : !available(year, index + 1)"
        :class="{ current: pickingYears ? firstYear + index === cursor.year : year === cursor.year && index + 1 === cursor.month }"
        @click="choose(index)"
      >
        {{ pickingYears ? firstYear + index : month }}
      </button>
    </div>
    <div v-else class="calendarWrapper">
      <calendar.Grid
        v-for="month in grid"
        :key="month.value.toString()"
        class="calendarGrid"
      >
        <calendar.GridHead>
          <calendar.GridRow class="calendarGridRow">
            <calendar.HeadCell
              v-for="(day, dayIndex) in weekDays"
              :key="dayIndex"
              class="calendarHeadCell"
            >
              {{ day }}
            </calendar.HeadCell>
          </calendar.GridRow>
        </calendar.GridHead>
        <calendar.GridBody class="calendarGridWrapper">
          <calendar.GridRow
            v-for="(weekDates, index) in month.rows"
            :key="`weekDate-${index}`"
            class="calendarGridRow"
          >
            <calendar.Cell
              v-for="weekDate in weekDates"
              :key="weekDate.toString()"
              :date="weekDate"
              class="calendarCell"
            >
              <calendar.CellTrigger
                v-if="weekDate.month === month.value.month"
                :day="weekDate"
                :month="month.value"
                class="calendarCellTrigger"
              />
              <div
                v-else
                class="calendarCellEmpty"
              />
            </calendar.Cell>
          </calendar.GridRow>
        </calendar.GridBody>
      </calendar.Grid>
    </div>

    <slot name="footer" />
  </calendar.Root>
</template>

<style lang="scss" scoped>
.calendar {
  border-radius: 8px;
  width: 300px;
  max-width: 100%;
  box-sizing: border-box;

  &.is-full-width {
    width: 100%;
    max-width: 100%;
  }
}

.calendarHeader {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.calendarNavButton {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  width: 2.25rem;
  height: 2.25rem;
  color: var(--fg-primary-color);
  background-color: transparent;
  cursor: pointer;
  border-radius: var(--r-s);
  border: 1px solid var(--border-secondary-color);
  transition:
    background-color 0.2s,
    color 0.2s;

  &:hover {
    background-color: var(--bg-hover-color);
  }

  &:disabled,
  &[data-disabled] {
    color: var(--fg-muted-color);
    opacity: 0.4;
    pointer-events: none;
  }
}

.calendarHeading,
.periodGrid button {
  background: transparent;
  border: none;
  border-radius: var(--r-s);
  color: var(--fg-primary-color);
  font: inherit;

  &:enabled {
    cursor: pointer;
    &:hover {
      background: var(--bg-hover-color);
    }
  }
}

.periodGrid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  padding-top: 0.75rem;
  min-height: calc(240px + 3rem);
  font-size: 0.875rem;

  button:disabled {
    opacity: 0.4;
  }
  button.current {
    color: var(--fg-accent-color);
    background-color: color-mix(in srgb, var(--fg-accent-color) 12%, transparent);
  }
}

.calendarHeading {
  padding: 6px;
  font-weight: 600;
  font-size: 1rem;
  color: var(--fg-primary-color);
  text-transform: capitalize;
}

.calendarWrapper {
  display: flex;
  padding-top: 0.75rem;
  flex-direction: column;
  width: 100%;
}

.calendarGrid {
  width: 100%;
  user-select: none;
  border-collapse: collapse;
  table-layout: fixed;
}

.calendarGridRow {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  width: 100%;
  gap: 2px;

  & + & {
    margin-top: 0.25rem;
  }
}

.calendarHeadCell {
  font-size: 0.875rem;
  color: var(--fg-secondary-color);
  font-weight: 500;
  text-align: center;
  padding-bottom: 0.5rem;
  border-bottom: 1px solid var(--border-secondary-color);
}

.calendarCell {
  position: relative;
  text-align: center;
}

.calendarCellEmpty {
  display: flex;
  position: relative;
  justify-content: center;
  align-items: center;
  width: 100%;
}

.calendarCellTrigger {
  display: flex;
  position: relative;
  justify-content: center;
  align-items: center;
  width: 100%;
  box-sizing: border-box;
  min-height: 40px;
  padding: 0.35rem 0;
  border: 1.5px solid transparent;
  outline: none;
  font-size: 0.95rem;
  font-weight: 500;
  color: var(--fg-primary-color);
  background-color: transparent;
  border-radius: var(--r-xs);
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    border-color 0.15s ease;

  &:hover {
    background-color: var(--bg-hover-color);
  }

  &:focus-visible {
    box-shadow: 0 0 0 2px var(--fg-accent-color);
  }

  &[data-disabled] {
    cursor: default;
    color: var(--fg-muted-color);
    opacity: 0.35;
  }

  &[data-unavailable] {
    cursor: default;
    color: var(--fg-muted-color);
    text-decoration: line-through;
    opacity: 0.35;
  }

  &[data-today] {
    border-color: var(--border-secondary-color);
  }

  &[data-highlighted],
  &[data-selected] {
    background-color: color-mix(in srgb, var(--fg-accent-color) 16%, var(--bg-secondary-color));
    color: var(--fg-primary-color);
    border-radius: 0;
  }

  .is-single &[data-selected],
  &[data-selection-start],
  &[data-selection-end] {
    border-color: var(--fg-accent-color);
    background-color: color-mix(in srgb, var(--fg-accent-color) 24%, var(--bg-secondary-color));
    color: var(--fg-primary-color);
    font-weight: 600;
  }

  &[data-selection-start] {
    border-top-left-radius: var(--r-s);
    border-bottom-left-radius: var(--r-s);
  }

  &[data-selection-end] {
    border-top-right-radius: var(--r-s);
    border-bottom-right-radius: var(--r-s);
  }

  .is-single &[data-selected],
  &[data-selection-start][data-selection-end] {
    border-radius: var(--r-s);
  }
}
</style>
