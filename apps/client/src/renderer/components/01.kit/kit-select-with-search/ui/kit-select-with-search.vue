<script setup lang="ts" generic="T extends string | number | object, Item extends KitDropdownItem<T> = KitDropdownItem<T>">
import type { KitDropdownItem } from '~/components/01.kit/kit-dropdown'
import { Icon } from '@iconify/vue'
import { onClickOutside, useElementBounding, useWindowSize } from '@vueuse/core'
import { KitInput } from '~/components/01.kit/kit-input'

export interface Props<T extends string | number | object, Item extends KitDropdownItem<T> = KitDropdownItem<T>> {
  modelValue: T | T[] | null
  items: Item[]
  label?: string
  placeholder?: string
  disabled?: boolean
  clearable?: boolean
  loading?: boolean
  multiple?: boolean
  creatable?: boolean
  createValue?: (label: string) => T
  icon?: string
  size?: 'sm' | 'md' | 'lg'
}

const props = withDefaults(defineProps<Props<T, Item>>(), {
  label: '',
  placeholder: 'Выберите значение...',
  disabled: false,
  clearable: true,
  loading: false,
  multiple: false,
  creatable: false,
  icon: undefined,
  size: 'md',
})
const emit = defineEmits<{
  (e: 'update:modelValue', value: T | T[] | null): void
}>()

const { height: windowHeight } = useWindowSize()

const wrapperRef = ref<HTMLElement | null>(null)

const { bottom: wrapperBottom, top: wrapperTop } = useElementBounding(wrapperRef)

const searchInputRef = ref<InstanceType<typeof KitInput> | null>(null)
const isOpen = ref(false)
const searchQuery = ref('')
const openDirection = ref<'down' | 'up'>('down')
const DROPDOWN_MIN_HEIGHT = 250

const hasValue = computed(() => props.modelValue != null && props.modelValue !== '')
const selectedItems = computed(() => {
  if (!hasValue.value)
    return []

  const modelValues = (Array.isArray(props.modelValue) ? props.modelValue : [props.modelValue]) as T[]

  return modelValues
    .map((value) => {
      const existingItem = props.items.find(item => item.value === value)

      return existingItem || { value, label: String(value) }
    })
    .filter(item => item.label)
})
const singleSelectedItemLabel = computed(() => {
  if (props.multiple || !hasValue.value)
    return ''

  return props.items.find(item => item.value === props.modelValue)?.label || ''
})
const filteredItems = computed(() => {
  if (!searchQuery.value)
    return props.items

  return props.items.filter(item =>
    item.label.toLowerCase().includes(searchQuery.value.toLowerCase()))
})

watch(isOpen, (isNowOpen) => {
  if (isNowOpen) {
    nextTick(() => {
      const spaceBelow = windowHeight.value - wrapperBottom.value
      const spaceAbove = wrapperTop.value

      if (spaceBelow < DROPDOWN_MIN_HEIGHT && spaceAbove > spaceBelow) {
        openDirection.value = 'up'
      }
      else {
        openDirection.value = 'down'
      }
    })
  }
})
watch(singleSelectedItemLabel, (newLabel) => {
  if (!isOpen.value)
    searchQuery.value = newLabel
}, { immediate: true })

function handleOpen() {
  if (props.disabled || isOpen.value)
    return

  isOpen.value = true

  if (!props.multiple)
    searchQuery.value = ''

  nextTick(() => {
    ;(searchInputRef.value?.$el as HTMLInputElement)?.focus()
  })
}
function handleClose() {
  if (!isOpen.value)
    return

  isOpen.value = false

  if (!props.multiple)
    searchQuery.value = singleSelectedItemLabel.value
  else
    searchQuery.value = ''
}
function toggleDropdown() {
  if (isOpen.value)
    handleClose()
  else
    handleOpen()
}
function selectItem(item: KitDropdownItem<T>) {
  if (props.multiple) {
    const model = Array.isArray(props.modelValue) ? [...props.modelValue] : []
    const index = model.findIndex(v => v === item.value)

    if (index === -1)
      model.push(item.value)
    else
      model.splice(index, 1)

    emit('update:modelValue', model)
    searchQuery.value = ''
  }
  else {
    if (props.modelValue === item.value)
      emit('update:modelValue', null)
    else
      emit('update:modelValue', item.value)

    handleClose()
  }
}
function removeItem(itemValue: T) {
  if (!props.multiple || !Array.isArray(props.modelValue))
    return

  const model = props.modelValue.filter(v => v !== itemValue)
  emit('update:modelValue', model)
}
function clearSelection() {
  emit('update:modelValue', props.multiple ? [] : null)
  searchQuery.value = ''
  handleOpen()
}
function isSelected(item: KitDropdownItem<T>): boolean {
  if (props.multiple)
    return Array.isArray(props.modelValue) && props.modelValue.includes(item.value)

  return props.modelValue === item.value
}
function handleAddNewItem() {
  if (!props.creatable || !props.createValue || !props.multiple || !searchQuery.value.trim())
    return

  const newValue = props.createValue(searchQuery.value.trim())
  const model = (Array.isArray(props.modelValue) ? [...props.modelValue] : []) as T[]

  if (!model.some(v => String(v).toLowerCase() === String(newValue).toLowerCase())) {
    model.push(newValue)
    emit('update:modelValue', model)
  }

  searchQuery.value = ''
}

onClickOutside(wrapperRef, handleClose)
</script>

<template>
  <div ref="wrapperRef" class="kit-select-with-search" :class="{ 'is-disabled': disabled }">
    <label v-if="label" @click="toggleDropdown">{{ label }}</label>

    <div
      v-if="multiple"
      class="chip-input-wrapper"
      :class="[
        `kit-input-${size}`,
        { 'is-focused': isOpen, 'has-icon': !!icon },
      ]"
      @click="handleOpen"
    >
      <Icon v-if="icon" :icon="icon" class="main-icon" />
      <div v-for="item in selectedItems" :key="String(item.value)" class="chip">
        <span>{{ item.label }}</span>
        <Icon icon="mdi:close-circle" class="chip-remove-icon" @click.stop="removeItem(item.value)" />
      </div>
      <input
        v-if="isOpen || selectedItems.length === 0"
        ref="searchInputRef"
        v-model="searchQuery"
        :placeholder="selectedItems.length === 0 ? placeholder : ''"
        :disabled="disabled"
        class="search-input"
        autocomplete="off"
        @focus="handleOpen"
        @click.stop="handleOpen"
        @keydown.enter.prevent="handleAddNewItem"
      >
      <button
        v-if="clearable && selectedItems.length > 0 && !disabled"
        type="button"
        class="clear-btn"
        aria-label="Очистить выбор"
        @click.stop="clearSelection"
      >
        <Icon icon="mdi:close" />
      </button>
    </div>

    <div v-else class="input-wrapper">
      <KitInput
        ref="searchInputRef"
        v-model="searchQuery"
        :placeholder="placeholder"
        :disabled="disabled"
        :icon="icon"
        :size="size"
        autocomplete="off"
        @focus="handleOpen"
        @click="handleOpen"
      />
      <button
        v-if="clearable && hasValue && !disabled"
        type="button"
        class="clear-btn"
        aria-label="Очистить выбор"
        @click.stop="clearSelection"
      >
        <Icon icon="mdi:close" />
      </button>
    </div>

    <Transition name="fade-dropdown">
      <div
        v-if="isOpen"
        class="dropdown-panel"
        :class="{ 'is-open-up': openDirection === 'up' }"
      >
        <ul v-if="filteredItems.length > 0 && !loading" class="dropdown-list">
          <li
            v-for="item in filteredItems"
            :key="String(item.value)"
            class="dropdown-item"
            :class="{ 'is-active': isSelected(item) }"
            @mousedown.prevent="selectItem(item)"
          >
            <slot name="item" :item="item">
              <Icon v-if="item.icon" :icon="item.icon" class="item-icon" />
              <span>{{ item.label }}</span>
            </slot>
            <Icon v-if="multiple && isSelected(item)" icon="mdi:check" class="item-check-icon" />
          </li>
        </ul>
        <div v-else-if="loading" class="dropdown-state">
          <Icon icon="mdi:loading" class="spin-icon" />
          <span>Загрузка...</span>
        </div>
        <div v-else class="dropdown-state">
          <span>Ничего не найдено</span>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
.kit-select-with-search {
  position: relative;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 6px;

  label {
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--fg-secondary-color);
    cursor: pointer;
  }
}

.input-wrapper {
  position: relative;
}

.clear-btn {
  position: absolute;
  right: 10px;
  top: 50%;
  transform: translateY(-50%);
  background: none;
  border: none;
  cursor: pointer;
  color: var(--fg-tertiary-color);
  padding: 4px;
  display: flex;
  align-items: center;
  border-radius: 50%;
  z-index: 3;

  &:hover {
    color: var(--fg-primary-color);
    background-color: var(--bg-hover-color);
  }
}

.dropdown-panel {
  position: absolute;
  width: 100%;
  max-height: 250px;
  overflow-y: auto;
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-primary-color);
  border-radius: var(--r-m);
  z-index: 100;
  box-shadow: var(--s-l);
  top: calc(100% + 4px);

  &.is-open-up {
    top: auto;
    bottom: calc(100% + 4px);
  }
}

.dropdown-list {
  list-style: none;
  margin: 0;
  padding: 6px;
}

.dropdown-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: var(--r-s);
  cursor: pointer;
  transition: background-color 0.2s;
  font-size: 0.95rem;

  &:hover {
    background-color: var(--bg-hover-color);
  }

  &.is-active {
    background-color: var(--bg-accent-overlay-color);
    color: var(--fg-accent-color);
    font-weight: 500;
  }

  &.is-disabled {
    cursor: default;
    opacity: 0.7;
    background-color: transparent;
  }
}

.item-icon {
  font-size: 1.1rem;
  color: var(--fg-secondary-color);
}

.item-check-icon {
  margin-left: auto;
  font-size: 1.1rem;
}

.dropdown-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 16px;
  text-align: center;
  color: var(--fg-secondary-color);
  font-size: 0.95rem;

  .spin-icon {
    font-size: 1.1rem;
    animation: spin 1s linear infinite;
  }
}

@keyframes spin {
  100% {
    transform: rotate(360deg);
  }
}

.chip-input-wrapper {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  background-color: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-s);
  cursor: text;
  transition: border-color 0.2s;
  position: relative;

  &.has-icon {
    padding-left: 40px;
  }

  &.is-focused {
    border-color: var(--border-focus-color);
  }

  .main-icon {
    position: absolute;
    left: 12px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--fg-tertiary-color);
    font-size: 1.25rem;
  }

  .search-input {
    flex-grow: 1;
    border: none;
    background: none;
    outline: none;
    color: var(--fg-primary-color);
    min-width: 120px;
    padding: 4px 0;

    &::placeholder {
      color: var(--fg-tertiary-color);
    }
  }
}

.chip {
  display: flex;
  align-items: center;
  gap: 6px;
  background-color: var(--bg-accent-color);
  color: var(--fg-on-accent-color);
  border-radius: var(--r-s);
  font-weight: 500;

  .chip-remove-icon {
    cursor: pointer;
    font-size: 1rem;
    opacity: 0.7;
    transition: opacity 0.2s;

    &:hover {
      opacity: 1;
    }
  }
}

.fade-dropdown-enter-active,
.fade-dropdown-leave-active {
  transition:
    opacity 0.2s ease,
    transform 0.2s ease;
}

.fade-dropdown-enter-from,
.fade-dropdown-leave-to {
  opacity: 0;
  transform: translateY(-5px);
}

.is-open-up.fade-dropdown-enter-from,
.is-open-up.fade-dropdown-leave-to {
  transform: translateY(5px);
}

.chip-input-wrapper {
  &.kit-input-sm {
    min-height: 38px;
    padding: 4px 36px 4px 10px;
    font-size: 0.875rem;

    &.has-icon {
      padding-left: 36px;
    }
    .main-icon {
      left: 10px;
      font-size: 1.125rem;
    }
    .search-input {
      font-size: 0.875rem;
    }
    .chip {
      padding: 2px 6px;
      font-size: 0.8125rem;
    }
  }

  &.kit-input-md {
    min-height: 46px;
    padding: 6px 40px 6px 12px;
    font-size: 1rem;

    &.has-icon {
      padding-left: 40px;
    }
    .main-icon {
      left: 12px;
      font-size: 1.25rem;
    }
    .search-input {
      font-size: 1rem;
    }
    .chip {
      padding: 4px 8px;
      font-size: 0.875rem;
    }
  }

  &.kit-input-lg {
    min-height: 54px;
    padding: 8px 44px 8px 14px;
    font-size: 1.125rem;

    &.has-icon {
      padding-left: 44px;
    }
    .main-icon {
      left: 14px;
      font-size: 1.375rem;
    }
    .search-input {
      font-size: 1.125rem;
    }
    .chip {
      padding: 6px 10px;
      font-size: 1rem;
    }
  }
}
</style>
