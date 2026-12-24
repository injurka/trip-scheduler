<script setup lang="ts">
import type { DayMetaBadgePreset } from '../lib/badge-presets'
import type { Booking, BookingSectionContent } from '~/components/04.features/trip-info/trip-sections/booking-section'
import type { DayMetaInfo } from '~/shared/types/models/activity'
import { Icon } from '@iconify/vue'
import { inferMetaKind, META_KIND_LIMIT } from '@injurka/trip-contract/meta-kind'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  TooltipArrow,
  TooltipContent,
  TooltipPortal,
  TooltipProvider,
  TooltipRoot,
  TooltipTrigger,
} from 'reka-ui'
import { v4 as uuidv4 } from 'uuid'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
import { KitInput } from '~/components/01.kit/kit-input'
import { KitMarkdownViewer } from '~/components/01.kit/kit-markdown-viewer'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import { DayBookingsModal } from '~/components/04.features/trip-info/trip-sections/booking-section'
import { lazyComponent } from '~/shared/lib/lazy-component'
import { TripSectionType } from '~/shared/types/models/trip'
import { badgePresets } from '../lib/badge-presets'
import { defaultLibrary, kindNames, resolveAppearance } from '../lib/markdown-library'

interface Props {
  meta: DayMetaInfo[]
  readonly?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits(['update:meta'])

const confirm = useConfirm()
const store = useModuleStore(['plan', 'sections'])

const KitInlineMdEditorWrapper = lazyComponent(() => import('~/components/01.kit/kit-inline-md-editor').then(module => module.KitInlineMdEditorWrapper))
const { getSelectedDay } = storeToRefs(store.plan)
const MarkdownStyleLibrary = lazyComponent(() => import('./markdown-style-library.vue'))
const isLibraryOpen = ref(false)
const showPreview = ref(false)
const isEditorOpen = ref(false)
const isViewerOpen = ref(false)
const currentItem = ref<DayMetaInfo | null>(null)
const hoveredTooltipBadgeId = ref<string | null>(null)
const iconSearchQuery = ref('')
const isAddMenuOpen = ref(false)
const isBookingsModalOpen = ref(false)
const defaultColors = [
  'var(--bg-secondary-color)',
  'var(--bg-tertiary-color)',
  '#FFADAD',
  '#FFD6A5',
  '#FDFFB6',
  '#A3D9A5',
  '#9BF6FF',
  '#A0C4FF',
  '#BDB2FF',
  '#FFC6FF',
]

const library = computed(() => store.plan.trip?.markdownLibrary ?? defaultLibrary())
const autoStyle = computed(() => currentItem.value && resolveAppearance({ ...currentItem.value, styleId: undefined }, library.value))
const inferredKind = computed(() => inferMetaKind(currentItem.value?.title ?? ''))
const kindLabel = computed(() => kindNames.find(([id]) => id === inferredKind.value)?.[1])
const currentItemContent = computed({
  get: () => currentItem.value?.content ?? '',
  set: (value) => {
    if (currentItem.value)
      currentItem.value.content = value
  },
})
const filteredIcons = computed(() => {
  if (!iconSearchQuery.value)
    return sharedIconList

  return sharedIconList.filter(icon => icon.toLowerCase().includes(iconSearchQuery.value.toLowerCase()))
})
const groupedPresets = computed(() => {
  return badgePresets.reduce((acc, preset) => {
    const category = preset.templateCategory || 'Прочее'

    if (!acc[category])
      acc[category] = []

    acc[category].push(preset)

    return acc
  }, {} as Record<string, DayMetaBadgePreset[]>)
})
const bookingsForSelectedDay = computed(() => {
  if (!getSelectedDay.value || !getSelectedDay.value.date)
    return []

  const bookingSection = store.sections.sections.find(s => s.type === TripSectionType.BOOKINGS)

  if (!bookingSection)
    return []

  const content = bookingSection.content as BookingSectionContent

  if (!content || !Array.isArray(content.bookings))
    return []

  const selectedDateStr = getSelectedDay.value.date.split('T')[0]
  const selectedDate = new Date(selectedDateStr)

  return content.bookings.filter(booking => isBookingOnDate(booking, selectedDateStr, selectedDate))
})

function isBookingOnDate(booking: Booking, dateString: string, selectedDate: Date): boolean {
  switch (booking.type) {
    case 'hotel': return isHotelBookingOnDate(booking, selectedDate)
    case 'flight': return isFlightBookingOnDate(booking, dateString)
    case 'train': return isDateTimeOnDate(booking.data.departureDateTime, dateString)
    case 'car': return isCarBookingOnDate(booking, dateString)
    case 'other': return isOtherBookingOnDate(booking, dateString)
    case 'attraction': return isDateTimeOnDate(booking.data.dateTime, dateString)
  }
}
function isHotelBookingOnDate(booking: Extract<Booking, { type: 'hotel' }>, selectedDate: Date): boolean {
  const { checkInDate, checkOutDate } = booking.data

  if (!checkInDate || !checkOutDate)
    return false

  return selectedDate >= new Date(checkInDate.split('T')[0])
    && selectedDate < new Date(checkOutDate.split('T')[0])
}
function isFlightBookingOnDate(booking: Extract<Booking, { type: 'flight' }>, dateString: string): boolean {
  return Boolean(booking.data.segments?.some(segment => isDateTimeOnDate(segment.departureDateTime, dateString)))
}
function isCarBookingOnDate(booking: Extract<Booking, { type: 'car' }>, dateString: string): boolean {
  // Авто: аренда и трансфер могут длиться несколько дней — показываем в день начала и в день окончания.
  return isDateTimeOnDate(booking.data.pickupDateTime, dateString)
    || isDateTimeOnDate(booking.data.dropoffDateTime, dateString)
}
function isOtherBookingOnDate(booking: Extract<Booking, { type: 'other' }>, dateString: string): boolean {
  return isDateTimeOnDate(booking.data.startDateTime, dateString)
    || isDateTimeOnDate(booking.data.endDateTime, dateString)
}
function isDateTimeOnDate(value: string | null | undefined, dateString: string): boolean {
  return Boolean(value?.startsWith(dateString))
}
function getContrastColor(hexcolor: string | undefined): string {
  if (!hexcolor)
    return '#000000'

  if (hexcolor.startsWith('var(')) {
    return 'var(--fg-primary-color)'
  }

  hexcolor = hexcolor.replace('#', '')
  const r = Number.parseInt(hexcolor.substring(0, 2), 16)
  const g = Number.parseInt(hexcolor.substring(2, 4), 16)
  const b = Number.parseInt(hexcolor.substring(4, 6), 16)
  const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000

  return (yiq >= 128) ? '#000000' : '#FFFFFF'
}
function openEditor(item?: DayMetaInfo) {
  currentItem.value = {
    ...(item || {
      id: uuidv4(),
      title: '',
      subtitle: '',
      color: defaultColors[0],
      icon: 'mdi:information-outline',
      content: '',
    }),
  }
  showPreview.value = false
  isEditorOpen.value = true
}
function openViewer(item: DayMetaInfo) {
  if (!item.content)
    return

  currentItem.value = item
  isViewerOpen.value = true
}
function handleSave() {
  const item = currentItem.value

  if (!item?.title.trim())
    return

  const updated = { ...item, title: item.title.trim(), kind: item.kind?.trim() || undefined }
  const meta = [...props.meta]
  const index = meta.findIndex(entry => entry.id === item.id)
  meta[index < 0 ? meta.length : index] = updated
  emit('update:meta', meta)
  closeEditor()
}
async function handleDelete(item: DayMetaInfo) {
  const isConfirmed = await confirm({
    title: `Удалить "${item.title}"?`,
    description: 'Это действие нельзя будет отменить.',
  })

  if (isConfirmed) {
    const newMeta = props.meta.filter(m => m.id !== item.id)
    emit('update:meta', newMeta)
  }
}
function closeEditor() {
  isEditorOpen.value = false
}
function closeViewer() {
  isViewerOpen.value = false
}
function applyPreset(preset: DayMetaBadgePreset) {
  const newItem: DayMetaInfo = {
    id: uuidv4(),
    kind: preset.kind,
    styleId: preset.styleId,
    title: preset.title || '',
    subtitle: preset.subtitle || '',
    icon: preset.icon || 'mdi:information-outline',
    color: preset.color || defaultColors[0],
    content: preset.content || '',
  }
  openEditor(newItem)
}
function createBlankBadge() {
  openEditor()
}
</script>

<template>
  <div class="day-meta-badges-container">
    <div class="badges-wrapper">
      <!-- Новый бейдж для бронирований -->
      <div v-if="bookingsForSelectedDay.length > 0" class="badge-wrapper">
        <button
          class="badge booking-badge"
          @click="isBookingsModalOpen = true"
        >
          <Icon icon="mdi:ticket-confirmation-outline" class="badge-icon" />
          <div class="badge-text">
            <span class="badge-title">Бронирования</span>
            <span class="badge-subtitle">({{ bookingsForSelectedDay.length }})</span>
          </div>
        </button>
      </div>

      <TooltipProvider :delay-duration="200">
        <template v-for="item in meta" :key="item.id">
          <TooltipRoot
            v-if="item.content"
            :open="hoveredTooltipBadgeId === item.id"
            @update:open="isOpen => hoveredTooltipBadgeId = isOpen ? item.id : null"
          >
            <TooltipTrigger as-child>
              <div class="badge-wrapper">
                <button
                  class="badge"
                  :style="{
                    backgroundColor: `${item.color}70`,
                    color: getContrastColor(item.color),
                    borderColor: `${item.color}50`,
                  }"
                  @click="openViewer(item)"
                >
                  <Icon v-if="item.icon" :icon="item.icon" class="badge-icon" />
                  <div class="badge-text">
                    <span class="badge-title">{{ item.title }}</span>
                    <span v-if="item.subtitle" class="badge-subtitle">{{ item.subtitle }}</span>
                  </div>
                </button>
                <div v-if="!readonly" class="badge-actions">
                  <KitTooltip text="Редактировать">
                    <button class="action-btn edit" aria-label="Редактировать блок" @click="openEditor(item)">
                      <Icon icon="mdi:pencil-outline" />
                    </button>
                  </KitTooltip>
                  <KitTooltip text="Удалить">
                    <button class="action-btn delete" aria-label="Удалить блок" @click="handleDelete(item)">
                      <Icon icon="mdi:trash-can-outline" />
                    </button>
                  </KitTooltip>
                </div>
              </div>
            </TooltipTrigger>
            <TooltipPortal>
              <TooltipContent
                class="badge-tooltip-content"
                :side-offset="8"
                side="top"
              >
                <KitMarkdownViewer :appearance="resolveAppearance(item, library)" :accent-color="item.color" :markdown="item.content || ''" />
                <TooltipArrow class="badge-tooltip-arrow" />
              </TooltipContent>
            </TooltipPortal>
          </TooltipRoot>
          <div v-else class="badge-wrapper">
            <button
              class="badge"
              :style="{
                backgroundColor: `${item.color}70`,
                color: getContrastColor(item.color),
                borderColor: `${item.color}50`,
              }"
            >
              <Icon v-if="item.icon" :icon="item.icon" class="badge-icon" />
              <div class="badge-text">
                <span class="badge-title">{{ item.title }}</span>
                <span v-if="item.subtitle" class="badge-subtitle">{{ item.subtitle }}</span>
              </div>
            </button>
            <div v-if="!readonly" class="badge-actions">
              <KitTooltip text="Редактировать">
                <button class="action-btn edit" aria-label="Редактировать блок" @click="openEditor(item)">
                  <Icon icon="mdi:pencil-outline" />
                </button>
              </KitTooltip>
              <KitTooltip text="Удалить">
                <button class="action-btn delete" aria-label="Удалить блок" @click="handleDelete(item)">
                  <Icon icon="mdi:trash-can-outline" />
                </button>
              </KitTooltip>
            </div>
          </div>
        </template>
      </TooltipProvider>
    </div>

    <DropdownMenuRoot v-if="!readonly" v-model:open="isAddMenuOpen" :modal="false">
      <DropdownMenuTrigger as-child>
        <KitBtn
          variant="subtle"
          icon="mdi:plus-circle-outline"
          class="add-badge-btn"
        >
          Добавить инфо
        </KitBtn>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="add-badge-dropdown" :side-offset="8" align="start">
          <DropdownMenuItem class="preset-item" @select="isLibraryOpen = true">
            <div class="preset-icon-wrapper">
              <Icon icon="mdi:palette-outline" />
            </div>
            <span class="preset-title">Стили и правила поездки</span>
          </DropdownMenuItem>
          <DropdownMenuItem class="preset-item" @click="createBlankBadge">
            <div class="preset-icon-wrapper">
              <Icon icon="mdi:pencil-plus-outline" />
            </div>
            <div class="preset-text">
              <span class="preset-title">Пустой блок</span>
              <span class="preset-description">Создать информационный блок с нуля</span>
            </div>
          </DropdownMenuItem>

          <template v-for="(presets, category) in groupedPresets" :key="category">
            <DropdownMenuSeparator class="dropdown-separator" />
            <DropdownMenuLabel class="category-label">
              {{ category }}
            </DropdownMenuLabel>
            <DropdownMenuItem
              v-for="preset in presets"
              :key="preset.templateName"
              class="preset-item"
              @click="applyPreset(preset)"
            >
              <div class="preset-icon-wrapper" :style="{ backgroundColor: `${preset.color}30` }">
                <Icon :icon="preset.icon || 'mdi:information-outline'" :style="{ color: preset.color }" />
              </div>
              <div class="preset-text">
                <span class="preset-title">{{ preset.templateName }}</span>
                <span class="preset-description">{{ preset.templateDescription }}</span>
              </div>
            </DropdownMenuItem>
          </template>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>

    <!-- Viewer Dialog -->
    <KitDialogWithClose
      v-if="currentItem"
      v-model:visible="isViewerOpen"
      :title="currentItem.title"
      :icon="currentItem.icon"
      :max-width="760"
      @update:visible="!$event && closeViewer()"
    >
      <KitMarkdownViewer :appearance="resolveAppearance(currentItem, library)" :accent-color="currentItem.color" :markdown="currentItem.content || ''" />
    </KitDialogWithClose>

    <!-- Editor Dialog -->
    <KitDialogWithClose
      v-if="currentItem"
      v-model:visible="isEditorOpen"
      :title="currentItem.id && meta.some(m => m.id === currentItem?.id) ? 'Редактирование' : 'Новая информация'"
      icon="mdi:pencil-outline"
    >
      <div class="editor-form">
        <KitInput v-model="currentItem.title" label="Заголовок" placeholder="Название поля (напр. 'Темп')" />
        <KitInput v-model="currentItem.subtitle" label="Подзаголовок" placeholder="Значение поля (напр. 'Низкий')" />
        <div class="icon-picker">
          <label>Иконка</label>
          <KitInput v-model="iconSearchQuery" placeholder="Поиск иконки (напр. 'car')" icon="mdi:magnify" />
          <div class="icon-picker-grid">
            <button
              v-for="icon in filteredIcons"
              :key="icon"
              class="icon-option"
              :class="{ 'is-active': currentItem.icon === icon }"
              @click="currentItem.icon = icon"
            >
              <Icon :icon="icon" />
            </button>
          </div>
        </div>
        <div class="color-picker">
          <label>Цвет</label>
          <div class="color-options">
            <input v-model="currentItem.color" type="color" class="color-input">
            <button
              v-for="color in defaultColors"
              :key="color"
              class="color-option"
              :style="{ backgroundColor: color }"
              :class="{ 'is-active': currentItem.color === color }"
              @click="currentItem.color = color"
            />
          </div>
        </div>
        <div class="appearance-settings">
          <label>Тип информации
            <input
              v-model="currentItem.kind"
              list="badge-kinds"
              :maxlength="META_KIND_LIMIT"
              :placeholder="kindLabel || 'Автоматически по заголовку'"
            >
            <datalist id="badge-kinds">
              <option v-for="[id, name] in kindNames" :key="id" :value="id">{{ name }}</option>
            </datalist>
          </label>
          <label>Оформление Markdown
            <select v-model="currentItem.styleId">
              <option :value="undefined">Авто · {{ autoStyle?.name || 'Стандартное' }}</option>
              <option value="standard">Стандартное</option>
              <option v-if="currentItem.styleId && currentItem.styleId !== 'standard' && !library.styles.some(s => s.id === currentItem?.styleId)" :value="currentItem.styleId">Стандартное (стиль удалён)</option>
              <option v-for="style in library.styles" :key="style.id" :value="style.id">{{ style.name }}</option>
            </select>
          </label>
          <KitBtn
            size="sm"
            variant="text"
            icon="mdi:palette-outline"
            @click="isLibraryOpen = true"
          >
            Стили и правила
          </KitBtn>
        </div>
        <div class="content-editor">
          <div class="preview-actions">
            <label>Содержимое (Markdown)</label>
            <KitBtn variant="text" size="sm" @click="showPreview = !showPreview">
              {{ showPreview ? 'Скрыть просмотр' : 'Предпросмотр' }}
            </KitBtn>
          </div>
          <KitMarkdownViewer
            v-if="showPreview"
            class="inline-preview"
            :appearance="resolveAppearance(currentItem, library)"
            :accent-color="currentItem.color"
            :markdown="currentItem.content"
            placeholder="Добавьте текст для предпросмотра"
          />
          <KitInlineMdEditorWrapper v-model="currentItemContent" placeholder="Детальное описание, которое появится при клике..." />
        </div>
        <div class="editor-actions">
          <KitBtn variant="text" @click="closeEditor">
            Отмена
          </KitBtn>
          <KitBtn :disabled="!currentItem.title.trim()" @click="handleSave">
            Сохранить
          </KitBtn>
        </div>
      </div>
    </KitDialogWithClose>

    <MarkdownStyleLibrary
      v-if="isLibraryOpen && !readonly"
      :library="library"
      :item="isEditorOpen && currentItem ? currentItem : undefined"
      @close="isLibraryOpen = false"
      @apply="currentItem && (currentItem.styleId = $event)"
    />

    <!-- Модальное окно с бронированиями -->
    <DayBookingsModal
      v-if="bookingsForSelectedDay.length > 0"
      v-model:visible="isBookingsModalOpen"
      :bookings="bookingsForSelectedDay"
      :day="getSelectedDay"
    />
  </div>
</template>

<style scoped lang="scss">
.day-meta-badges-container {
  padding: 16px 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
  max-width: 1000px;
  margin: 0 auto;
  margin-bottom: 8px;
}

.badges-wrapper {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;

  @include media-down(sm) {
    > div {
      flex-grow: 1;

      > button {
        width: 100%;
        justify-content: center;
      }
    }
  }
}

.badge-wrapper {
  position: relative;
  min-width: 0;
  max-width: 100%;

  &:hover .badge-actions,
  &:focus-within .badge-actions {
    opacity: 1;
    pointer-events: auto;
    transform: translateY(0);
  }
}

.badge {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: var(--r-s);
  font-weight: 500;
  cursor: pointer;
  border: 1px solid;
  transition: all 0.2s ease;
  backdrop-filter: blur(4px);

  @include hover {
    & {
      box-shadow: var(--s-m);
    }
  }
}

.booking-badge {
  background-color: rgba(var(--fg-accent-color-rgb), 0.15);
  color: var(--fg-accent-color);
  border-color: rgba(var(--fg-accent-color-rgb), 0.3);
}

.badge-icon {
  font-size: 1.1rem;
  flex-shrink: 0;
}

.badge-text {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.badge-title {
  font-family: var(--font-accent);
  font-weight: 600;
  font-size: 1rem;
}

.badge-subtitle {
  font-family: var(--font-accent);
  font-weight: 500;
  font-size: 0.9rem;

  @include media-down(sm) {
    display: none;
  }
}

.badge-actions {
  position: absolute;
  top: -17px;
  pointer-events: none;
  right: -8px;
  display: flex;
  gap: 4px;
  opacity: 0;
  transform: translateY(5px);
  transition: all 0.2s ease;
  z-index: 5;

  .action-btn {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background-color: var(--bg-tertiary-color);
    border: 1px solid var(--border-secondary-color);
    color: var(--fg-secondary-color);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 4px;

    &.edit:hover {
      color: var(--fg-accent-color);
      border-color: var(--fg-accent-color);
    }

    &.delete:hover {
      color: var(--fg-error-color);
      border-color: var(--fg-error-color);
    }
  }
}

@media (hover: none), (max-width: 700px) {
  .badge-wrapper {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .badge {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .badge-actions {
    position: static;
    opacity: 1;
    transform: none;
    pointer-events: auto;

    .action-btn {
      width: 34px;
      height: 34px;
    }
  }
}

.add-badge-btn {
  width: fit-content;
}

.editor-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.editor-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--border-secondary-color);
}
.color-picker,
.icon-picker {
  label {
    display: block;
    margin-bottom: 6px;
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--fg-secondary-color);
  }
}
.color-options {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.color-option {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 2px solid var(--bg-primary-color);
  outline: 1px solid var(--border-secondary-color);
  cursor: pointer;
  transition: all 0.2s;
  &.is-active {
    border-color: var(--fg-accent-color);
    transform: scale(1.1);
  }
}

.color-input {
  width: 32px;
  height: 32px;
  border: none;
  background: none;
  border-radius: 50%;
  cursor: pointer;
  -webkit-appearance: none;
  -moz-appearance: none;
  appearance: none;
  padding: 0;
  &::-webkit-color-swatch-wrapper {
    padding: 0;
  }
  &::-webkit-color-swatch {
    border: 1px solid var(--border-secondary-color);
    border-radius: 50%;
  }
}

.icon-picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.icon-picker-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(36px, 1fr));
  gap: 8px;
  max-height: 142px;
  overflow-y: auto;
  background-color: var(--bg-secondary-color);
  padding: 8px;
  border-radius: var(--r-s);

  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-thumb {
    background: var(--border-primary-color);
    border-radius: 3px;
  }
  &::-webkit-scrollbar-track {
    background: transparent;
  }
}
.icon-option {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--r-s);
  border: 1px solid transparent;
  background-color: var(--bg-tertiary-color);
  color: var(--fg-secondary-color);
  cursor: pointer;
  font-size: 1.4rem;
  transition: all 0.2s ease;

  &:hover {
    background-color: var(--bg-hover-color);
    color: var(--fg-primary-color);
  }
  &.is-active {
    color: var(--fg-accent-color);
    border-color: var(--fg-accent-color);
    background-color: var(--bg-hover-color);
  }
}

.content-editor {
  label {
    display: block;
    margin-bottom: 6px;
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--fg-secondary-color);
  }
  :deep(.kit-inline-md-editor-minimal .milkdown > div) {
    border: 1px solid var(--border-primary-color);
    border-radius: var(--r-s);
    padding: 8px;
  }
}

.appearance-settings,
.preview-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}

.appearance-settings {
  padding: 12px;
  background: var(--bg-secondary-color);
  border-radius: var(--r-s);

  label {
    display: grid;
    flex: 1 1 200px;
    gap: 6px;
    min-width: 0;
    font-size: 0.875rem;
  }
  input,
  select {
    min-width: 0;
    border: 1px solid var(--border-secondary-color);
    border-radius: var(--r-s);
    padding: 10px;
    font: inherit;
    color: var(--fg-primary-color);
    background-color: var(--bg-primary-color);
  }
}
.inline-preview {
  margin: 8px 0 16px;
  max-height: 40vh;
  overflow: auto;
}

.add-badge-dropdown {
  max-height: min(70dvh, var(--reka-dropdown-menu-content-available-height, 70dvh));
  overflow-y: auto;
  width: min(350px, 92vw);
  background: var(--bg-primary-color);
  border: 1px solid var(--border-primary-color);
  border-radius: var(--r-m);
  box-shadow: var(--s-l);
  z-index: 50;
  padding: 8px;
}

.dropdown-separator {
  height: 1px;
  background-color: var(--border-secondary-color);
  margin: 6px -8px;
}

.category-label {
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 600;
  color: var(--fg-muted-color);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.preset-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px;
  border-radius: var(--r-s);
  cursor: pointer;
  user-select: none;
  outline: none;
  transition: background-color 0.2s ease;

  &[data-highlighted] {
    background: var(--bg-hover-color);
  }
}

.preset-icon-wrapper {
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--bg-secondary-color);
  border-radius: var(--r-s);

  .iconify {
    font-size: 18px;
    color: var(--fg-accent-color);
  }
}

.preset-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.preset-title {
  font-weight: 500;
  color: var(--fg-primary-color);
  font-size: 14px;
}

.preset-description {
  font-size: 12px;
  color: var(--fg-secondary-color);
  white-space: normal;
}

.badge-tooltip-content {
  background-color: var(--bg-secondary-color);
  color: var(--fg-primary-color);
  border-radius: var(--r-s);
  padding: 8px 12px;
  font-size: 0.875rem;
  line-height: 1.5;
  border: 1px solid var(--border-primary-color);
  box-shadow: var(--s-l);
  max-width: min(680px, 92vw);
  &:has(.styled) {
    width: min(640px, 88vw);
  }
  max-height: 70dvh;
  overflow: auto;
  z-index: 100;

  &[data-state='delayed-open'],
  &[data-state='instant-open'] {
    animation: tooltip-fade-in 0.2s ease-out;
  }
  &[data-state='closed'] {
    animation: tooltip-fade-out 0.2s ease-in;
  }
}

:deep(.badge-tooltip-arrow) {
  fill: var(--bg-secondary-color);
  stroke: var(--border-primary-color);
  stroke-width: 1;
}

@keyframes tooltip-fade-in {
  from {
    opacity: 0;
    transform: scale(0.95);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@keyframes tooltip-fade-out {
  from {
    opacity: 1;
    transform: scale(1);
  }
  to {
    opacity: 0;
    transform: scale(0.95);
  }
}
</style>
