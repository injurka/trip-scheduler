<script setup lang="ts">
import type { HighlightStatus } from '../../composables/use-booking-section'
import type { BookingBase } from '../../models/types'
import { Icon } from '@iconify/vue'
import { useId } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitEditable } from '~/components/01.kit/kit-editable'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { vRipple } from '~/shared/directives/ripple'

type BookingIconTone = 'flight' | 'train' | 'hotel' | 'car' | 'attraction' | 'other'
interface Props {
  routePlaces?: [string | undefined, string | undefined]
  service?: string
  icon: string
  iconTone?: BookingIconTone
  readonly: boolean
  titleReadonly?: boolean
  highlightStatus?: HighlightStatus
  showDragHandle?: boolean
  startEditing?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  iconTone: 'other',
  titleReadonly: false,
  highlightStatus: null,
  showDragHandle: true,
})
const emit = defineEmits<{ (e: 'delete'): void }>()
const title = defineModel<string>('title', { required: true })
const status = defineModel<BookingBase['reservationStatus']>('status')

const confirm = useConfirm()
const detailsId = useId()

const statuses = {
  planned: 'В планах',
  action: 'Требует действия',
  confirmed: 'Забронировано',
} as const
const editing = ref(!props.readonly && props.startEditing === true)
const isDetailsVisible = ref(editing.value)

const displayTitle = computed(() => {
  const [from, to] = props.routePlaces ?? []

  if (!from || !to)
    return title.value

  const route = title.value.trim().replace(/ +[-–—] +/, ' → ')

  if (route !== `${from} → ${to}`)
    return title.value

  return {
    flight: 'Перелёт',
    train: 'Поезд',
    car: 'Поездка',
    other: 'Маршрут',
    hotel: '',
    attraction: '',
  }[props.iconTone]
})
const viewing = computed(() => props.readonly || !editing.value)
const highlightClass = computed(() => {
  if (!props.highlightStatus)
    return ''

  return `highlight-${props.highlightStatus}`
})
const statusBadge = computed(() => {
  switch (props.highlightStatus) {
    case 'active': return { text: 'Сейчас', icon: 'mdi:play-circle-outline' }
    case 'next': return { text: 'Далее', icon: 'mdi:skip-next-circle-outline' }
    case 'closest': return { text: 'Ближайшее', icon: 'mdi:clock-start' }
    default: return null
  }
})

watch(() => props.readonly, () => {
  editing.value = false
})

function toggleEdit() {
  editing.value = !editing.value
  isDetailsVisible.value = true
}
function toggleDetails() {
  editing.value = false
  isDetailsVisible.value = !isDetailsVisible.value
}
async function handleDelete() {
  const isConfirmed = await confirm({
    title: 'Подтвердите удаление',
    description: 'Вы уверены, что хотите удалить это бронирование? Это действие необратимо.',
    confirmText: 'Удалить',
    type: 'danger',
  })

  if (isConfirmed) {
    emit('delete')
  }
}
</script>

<template>
  <div class="booking-card" :class="[{ viewing }, highlightClass, `icon-tone-${iconTone}`]">
    <header v-ripple class="card-header" @click="toggleDetails">
      <div class="title-container">
        <KitTooltip v-if="!readonly && showDragHandle" text="Перетащить">
          <button
            class="drag-handle"
            type="button"
            aria-label="Перетащить"
            @click.stop
          >
            <Icon icon="mdi:drag-vertical" />
          </button>
        </KitTooltip>
        <Icon :icon="icon" class="title-icon" :class="`is-${iconTone}`" />

        <span
          v-if="viewing || titleReadonly"
          class="card-title"
          :class="{ compact: routePlaces }"
          :data-kit-tooltip="title"
        >
          {{ displayTitle }}
          <span v-if="service && service !== displayTitle" class="service"> · {{ service }}</span>
        </span>
        <KitEditable
          v-else
          v-model="title"
          :readonly="readonly"
          class="group-name"
          placeholder="Введите заголовок"
          @click.stop
        />

        <div v-if="$slots.badge" class="badge-slot">
          <slot name="badge" />
        </div>

        <span v-if="status && statuses[status]" class="reservation" :class="status">
          {{ statuses[status] }}
        </span>
        <div v-if="statusBadge" class="status-badge" :class="`status-badge--${highlightStatus}`">
          <Icon :icon="statusBadge.icon" />
          <span>{{ statusBadge.text }}</span>
        </div>
      </div>
      <div class="card-actions">
        <button
          v-if="!readonly"
          type="button"
          :aria-label="editing ? 'Завершить редактирование' : 'Редактировать бронирование'"
          :aria-pressed="editing"
          @click.stop="toggleEdit"
        >
          <Icon :icon="editing ? 'mdi:check' : 'mdi:pencil-outline'" />
        </button>
        <KitTooltip v-if="$slots.details" text="Подробнее">
          <button
            class="details-btn"
            type="button"
            :aria-expanded="isDetailsVisible"
            :aria-controls="detailsId"
            :aria-label="isDetailsVisible ? 'Скрыть подробности' : 'Показать подробности'"
            @click.stop="toggleDetails"
          >
            <Icon :icon="isDetailsVisible ? 'mdi:chevron-up' : 'mdi:chevron-down'" />
          </button>
        </KitTooltip>
      </div>
    </header>
    <div class="card-body">
      <slot :viewing="viewing" />

      <div
        v-if="$slots.details"
        :id="detailsId"
        class="details-collapse-wrapper"
        :class="{ 'is-open': isDetailsVisible }"
        :inert="!isDetailsVisible"
        :aria-hidden="!isDetailsVisible"
      >
        <div class="details-collapse-inner">
          <div class="details-content">
            <div v-if="!viewing" class="edit-actions">
              <span>Статус</span>
              <KitBtn
                v-for="(label, key) in statuses"
                :key="key"
                size="sm"
                :variant="status === key ? 'solid' : 'outlined'"
                :aria-pressed="status === key"
                @click="status = status === key ? undefined : key"
              >
                {{ label }}
              </KitBtn>
            </div>
            <slot name="details" :viewing="viewing" />
            <div v-if="!viewing" class="edit-actions">
              <KitBtn
                variant="text"
                size="sm"
                class="delete-btn"
                icon="mdi:trash-can-outline"
                @click="handleDelete"
              >
                Удалить
              </KitBtn>
              <KitBtn size="sm" icon="mdi:check" @click="toggleEdit">
                Готово
              </KitBtn>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.booking-card {
  background-color: var(--bg-secondary-color);
  border-radius: var(--r-m);
  border: 1px solid var(--border-primary-color);
  container-type: inline-size;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition:
    background-color 0.3s ease,
    border-color 0.3s ease,
    box-shadow 0.3s ease;
  min-width: 0;

  &.icon-tone-flight {
    --booking-icon-color: #38bdf8;
  }
  &.icon-tone-train {
    --booking-icon-color: #a78bfa;
  }
  &.icon-tone-hotel {
    --booking-icon-color: #34d399;
  }
  &.icon-tone-car {
    --booking-icon-color: #f59e0b;
  }
  &.icon-tone-attraction {
    --booking-icon-color: #f472b6;
  }
  &.icon-tone-other {
    --booking-icon-color: #94a3b8;
  }

  @include hover {
    & {
      box-shadow: var(--s-m);
    }
  }

  &.highlight-active {
    border-color: var(--fg-success-color);
    box-shadow:
      0 0 0 1px var(--fg-success-color),
      var(--s-m);
    background-color: rgba(var(--fg-success-color-rgb), 0.03);
  }

  &.highlight-next {
    border-color: var(--fg-info-color);
    border-style: dashed;
    background-color: rgba(var(--fg-info-color-rgb), 0.02);
  }

  &.highlight-closest {
    border-color: var(--fg-accent-color);
    box-shadow: 0 0 0 1px var(--fg-accent-color);
  }
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.45rem 0.7rem 0 1rem;
  cursor: pointer;
}

.title-container {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex: 1;
  min-width: 0;
  margin-right: 8px;
  flex-wrap: wrap;

  :deep(.kit-tooltip-wrapper),
  :deep(.kit-tooltip-trigger) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
}

.badge-slot {
  display: flex;
  align-items: center;
  margin-left: auto;
  max-width: 100%;
  flex-wrap: wrap;
  gap: 0.3rem;
  &:empty {
    display: none;
  }
}

.status-badge {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.75rem;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: var(--r-full);
  border: 1px solid currentColor;
  background-color: var(--bg-primary-color);
  margin-left: auto;
  white-space: nowrap;

  flex-shrink: 0;

  &--active {
    color: var(--fg-success-color);
  }

  &--next {
    color: var(--fg-info-color);
  }

  &--closest {
    color: var(--fg-accent-color);
  }
}

.title-icon {
  padding: 0.45rem;
  box-sizing: content-box;
  font-size: 1.15rem;
  flex-shrink: 0;
  color: color-mix(in srgb, var(--booking-icon-color) 85%, var(--fg-primary-color));
  background: color-mix(in srgb, var(--booking-icon-color) 13%, transparent);
  border-radius: 50%;
}

.card-title {
  font-size: 1rem;
  font-weight: 600;
  flex: 1 1 8rem;
  overflow-wrap: anywhere;
  line-height: 1.35;
  &.compact {
    font-size: 0.825rem;
    color: var(--fg-secondary-color);
  }
}

.service {
  color: var(--fg-primary-color);
}

.reservation {
  font-size: 0.8rem;
  color: var(--fg-secondary-color);
  &.confirmed {
    color: var(--fg-success-color);
  }
  &.action {
    color: var(--fg-accent-color);
    font-weight: 600;
  }
}

.edit-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  font-size: 0.85rem;
  .delete-btn {
    color: var(--fg-error-color);
    margin-right: auto;
  }
}

.group-name {
  min-width: 0;
  flex: 1;
}

.card-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
}

.card-actions button {
  color: var(--fg-tertiary-color);
  font-size: 1.1rem;
  transition: all 0.2s ease;
  border-radius: 50%;
  width: 36px;
  height: 36px;
  display: inline-flex;
  align-items: center;
  justify-content: center;

  &:hover {
    background-color: var(--bg-hover-color);
    color: var(--fg-primary-color);
  }
}

@media (pointer: coarse) {
  .card-actions button,
  .drag-handle,
  .edit-actions button {
    min-height: 44px;
    min-width: 44px;
  }
}

@container (max-width: 480px) {
  .card-header {
    padding: 0.35rem 0.4rem 0 0.65rem;
  }
  .title-container {
    gap: 0.35rem;
    margin-right: 0;
  }
  .card-title {
    flex-basis: 5rem;
  }
  .card-header .group-name {
    flex-basis: 100%;
  }
  .booking-card .card-body {
    padding-inline: 0.7rem;
  }
  .details-content :deep(.details-grid),
  .card-body :deep(.card-content) {
    grid-template-columns: minmax(0, 1fr);
    > * {
      grid-column: 1 / -1;
    }
  }
}

.card-body {
  overflow-wrap: anywhere;
  :deep(.details-grid > *),
  :deep(.card-content > *) {
    min-width: 0;
  }
}

.viewing {
  :deep(.details-grid) {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
    > .span-2 {
      grid-column: 1 / -1;
    }
  }
  :deep(.field-label) {
    text-transform: none;
    color: var(--fg-secondary-color);
    font-size: 0.8rem;
    letter-spacing: normal;
    font-weight: 400;
  }
  :deep(.editor-wrapper.is-readonly) {
    padding: 0;
    border: 0;
    background: transparent;
  }
}

.drag-handle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  color: var(--fg-tertiary-color);
  font-size: 1.1rem;
  line-height: 1;
  cursor: grab;

  &:active {
    cursor: grabbing;
  }
}

.card-body {
  padding: 0.35rem 1rem 0.85rem;
}

.details-collapse-wrapper {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 0.25s cubic-bezier(0.4, 0, 0.2, 1);

  &.is-open {
    grid-template-rows: 1fr;
  }
}

.details-collapse-inner {
  overflow: hidden;
  min-height: 0;
}

.viewing .details-content:not(:has(.details-grid > *)) {
  border: 0;
  margin: 0;
  padding: 0;
  &::after {
    content: 'Дополнительных сведений нет';
    color: var(--fg-secondary-color);
    font-size: 0.85rem;
  }
}

.details-content {
  margin-top: 0.75rem;
  border-top: 1px dashed var(--border-primary-color);
  padding-top: 0.75rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  opacity: 0;
  transition: opacity 0.2s ease;

  .is-open & {
    opacity: 1;
  }
}
</style>
