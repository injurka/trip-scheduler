<script setup lang="ts">
import type { KitDropdownItem } from '~/components/01.kit/kit-dropdown'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { formatBytes } from '../../constants'

interface Breadcrumb {
  id: string | null
  name: string
}

interface TotalStats {
  count: number
  sizeBytes: number
  favoritesCount: number
}

interface Props {
  breadcrumbs: Breadcrumb[]
  totalStats: TotalStats
  isSelectionMode: boolean
  hasDocuments: boolean
  canAddFolder: boolean
  readonly: boolean
  isUploading: boolean
  uploadProgress: { current: number, total: number }
  compact: boolean
  explorerOpen: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'selectCrumb', id: string | null): void
  (e: 'toggleExplorer'): void
  (e: 'toggleSelectionMode'): void
  (e: 'addFolder'): void
  (e: 'openUpload'): void
}>()

const current = computed(() => props.breadcrumbs.at(-1) ?? { id: null, name: 'Все документы' })
const ancestors = computed(() => props.breadcrumbs.slice(0, -1))
const parent = computed(() => ancestors.value.length > 1 ? ancestors.value.at(-1) : undefined)
const hiddenAncestors = computed(() => ancestors.value.slice(1, -1))
const fullPath = computed(() => props.breadcrumbs.map(crumb => crumb.name).join(' / '))
const explorerLabel = computed(() => props.explorerOpen ? 'Скрыть папки и файлы' : 'Показать папки и файлы')
const uploadLabel = computed(() => props.isUploading && props.uploadProgress.total ? `Загрузка ${props.uploadProgress.current}/${props.uploadProgress.total}` : 'Загрузить файлы')
const fileCountLabel = computed(() => {
  const form = new Intl.PluralRules('ru').select(props.totalStats.count)
  const unit = form === 'one' ? 'файл' : form === 'few' ? 'файла' : 'файлов'

  return `${props.totalStats.count} ${unit}`
})

function pathItems(crumbs: Breadcrumb[]): KitDropdownItem<string>[] {
  return crumbs.map(crumb => ({ value: crumb.id ?? '', label: crumb.name, icon: crumb.id ? 'mdi:folder-outline' : 'mdi:folder-home-outline' }))
}
</script>

<template>
  <header class="section-header" :class="{ 'is-compact': compact }">
    <div class="header-left">
      <button
        type="button"
        class="header-icon explorer-btn"
        :class="{ 'is-active': explorerOpen }"
        :data-kit-tooltip="explorerLabel"
        :aria-label="explorerLabel"
        :aria-expanded="explorerOpen"
        @click="emit('toggleExplorer')"
      >
        <Icon :icon="explorerOpen && !compact ? 'mdi:page-layout-sidebar-left' : 'mdi:file-tree-outline'" />
      </button>
      <span class="header-divider" aria-hidden="true" />

      <nav class="breadcrumbs" aria-label="Путь к папке">
        <template v-if="compact && ancestors.length">
          <KitDropdown :items="pathItems(ancestors)" size="sm" @update:model-value="id => emit('selectCrumb', id || null)">
            <template #trigger>
              <button
                type="button"
                class="crumb current-crumb path-trigger"
                aria-current="location"
                :data-kit-tooltip="fullPath"
                :aria-label="`Путь к папке: ${fullPath}. Перейти к родительской папке`"
              >
                <Icon icon="mdi:folder-outline" class="crumb-icon" />
                <span class="crumb-text">{{ current.name }}</span>
                <Icon icon="mdi:chevron-down" class="crumb-separator" />
              </button>
            </template>
          </KitDropdown>
        </template>
        <template v-else>
          <template v-if="ancestors.length">
            <button
              type="button"
              class="crumb root-crumb"
              data-kit-tooltip="Все документы"
              aria-label="Все документы"
              @click="emit('selectCrumb', null)"
            >
              <Icon icon="mdi:folder-home-outline" class="crumb-icon" />
            </button>
            <Icon icon="mdi:chevron-right" class="crumb-separator" />
            <template v-if="hiddenAncestors.length">
              <KitDropdown :items="pathItems(hiddenAncestors)" size="sm" @update:model-value="id => emit('selectCrumb', id || null)">
                <template #trigger>
                  <button
                    type="button"
                    class="crumb hidden-crumbs"
                    aria-label="Промежуточные папки"
                    :data-kit-tooltip="fullPath"
                  >
                    <Icon icon="mdi:dots-horizontal" />
                  </button>
                </template>
              </KitDropdown>
              <Icon icon="mdi:chevron-right" class="crumb-separator" />
            </template>
            <template v-if="parent">
              <button
                type="button"
                class="crumb parent-crumb"
                :aria-label="parent.name"
                data-kit-tooltip
                @click="emit('selectCrumb', parent.id)"
              >
                <span class="crumb-text">{{ parent.name }}</span>
              </button>
              <Icon icon="mdi:chevron-right" class="crumb-separator" />
            </template>
          </template>
          <span class="crumb current-crumb" aria-current="location" :data-kit-tooltip="fullPath">
            <Icon v-if="!ancestors.length && !compact" icon="mdi:folder-home-outline" class="crumb-icon" />
            <span class="crumb-text">{{ compact && !ancestors.length ? 'Документы' : current.name }}</span>
          </span>
        </template>
      </nav>

      <span v-if="hasDocuments && !compact" class="docs-summary" :data-kit-tooltip="`Всего файлов: ${totalStats.count}, ${formatBytes(totalStats.sizeBytes)}`">
        {{ fileCountLabel }} · {{ formatBytes(totalStats.sizeBytes) }}
      </span>
    </div>

    <div v-if="!readonly" class="header-right">
      <button
        v-if="hasDocuments"
        type="button"
        class="header-icon mode-btn"
        :class="{ 'is-active': isSelectionMode }"
        :aria-pressed="isSelectionMode"
        :aria-label="isSelectionMode ? 'Выйти из режима выбора' : 'Выбрать несколько файлов'"
        :data-kit-tooltip="isSelectionMode ? 'Выйти из режима выбора' : 'Выбрать несколько файлов'"
        @click="emit('toggleSelectionMode')"
      >
        <Icon icon="mdi:checkbox-multiple-marked-outline" />
      </button>
      <button
        v-if="canAddFolder"
        type="button"
        class="header-action folder-action"
        data-kit-tooltip="Создать папку"
        aria-label="Создать папку"
        @click="emit('addFolder')"
      >
        <Icon icon="mdi:folder-plus-outline" />
        <span v-if="!compact">Папка</span>
      </button>
      <button
        type="button"
        class="header-action upload-action"
        :data-kit-tooltip="uploadLabel"
        :aria-label="uploadLabel"
        :disabled="isUploading"
        :aria-busy="isUploading"
        @click="emit('openUpload')"
      >
        <Icon :icon="isUploading ? 'mdi:loading' : 'mdi:cloud-upload-outline'" :class="{ 'is-spinning': isUploading }" />
        <span v-if="!compact">{{ isUploading ? uploadLabel : 'Загрузить' }}</span>
      </button>
    </div>
  </header>
</template>

<style scoped lang="scss">
.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
  min-height: 34px;
  font-size: 0.8125rem;
}
.header-left,
.header-right,
.breadcrumbs {
  display: flex;
  align-items: center;
  min-width: 0;
}
.header-left {
  flex: 1 1 0;
  gap: 8px;
}
.header-right {
  flex: 0 0 auto;
  gap: 6px;
}
.header-divider {
  flex: 0 0 1px;
  height: 18px;
  background: var(--border-secondary-color);
}
button {
  font: inherit;
  cursor: pointer;
  border: 0;
  color: var(--fg-secondary-color);
  background: transparent;
  border-radius: var(--r-s);
  transition:
    background-color 0.15s,
    color 0.15s;

  &:hover:not(:disabled) {
    background: var(--bg-hover-color);
    color: var(--fg-primary-color);
  }
  &:focus-visible {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: -2px;
  }
  &:disabled {
    cursor: wait;
    opacity: 0.72;
  }
}
.header-icon,
.header-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  height: 32px;
  gap: 6px;
  padding: 0 9px;
  white-space: nowrap;
  font-weight: 500;

  svg {
    flex: none;
    font-size: 17px;
  }
}
.header-icon {
  width: 32px;
  padding: 0;
  &.is-active {
    color: var(--fg-accent-color);
    background: color-mix(in srgb, var(--fg-accent-color) 10%, transparent);
  }
}
.folder-action {
  border: 1px solid var(--border-secondary-color);
}
.upload-action {
  color: var(--fg-inverted-color);
  background: var(--fg-accent-color);
  &:hover:not(:disabled) {
    color: var(--fg-inverted-color);
    background: var(--bg-action-hover-color);
  }
}
.breadcrumbs {
  gap: 2px;
  flex: 0 1 auto;
  max-width: 100%;
}
.crumb {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 5px;
  min-width: 0;
  height: 30px;
  white-space: nowrap;
}
.root-crumb,
.hidden-crumbs {
  flex: 0 0 26px;
  justify-content: center;
  font-size: 16px;
  padding: 0;
}
.parent-crumb {
  flex: 0 1 auto;
  max-width: 140px;
}
.current-crumb {
  color: var(--fg-primary-color);
  font-weight: 600;
  flex: 0 1 auto;
}
.crumb-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.crumb-icon,
.crumb-separator {
  flex-shrink: 0;
  font-size: 15px;
  color: var(--fg-tertiary-color);
}
.docs-summary {
  color: var(--fg-tertiary-color);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
  white-space: nowrap;
}
.is-compact {
  gap: 4px;
  .header-left {
    gap: 4px;
  }
  .header-right {
    gap: 3px;
  }
  .header-icon,
  .header-action {
    width: 36px;
    height: 36px;
    padding: 0;
  }
  .header-divider {
    display: none;
  }
  .breadcrumbs {
    flex: 1 1 0;
  }
  .crumb {
    height: 36px;
    padding-inline: 3px;
  }
  .path-trigger {
    max-width: 100%;
  }
}
@media (pointer: coarse) {
  .is-compact {
    .header-icon,
    .header-action {
      width: 44px;
      height: 44px;
    }
    .crumb {
      height: 44px;
    }
  }
}
.is-spinning {
  animation: document-spin 0.8s linear infinite;
}
@keyframes document-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .is-spinning {
    animation: none;
  }
}
</style>
