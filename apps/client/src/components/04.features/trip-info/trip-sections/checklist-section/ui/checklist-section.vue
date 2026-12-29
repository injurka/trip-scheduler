<script setup lang="ts">
import type { ChecklistItem, ChecklistSectionContent, ChecklistTab, ChecklistTabConfig } from '../models/types'
import { Icon } from '@iconify/vue'
import { nextTick, ref, watch } from 'vue'
import draggable from 'vuedraggable'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDivider } from '~/components/01.kit/kit-divider'
import { KitInput } from '~/components/01.kit/kit-input'
import { KitTabs } from '~/components/01.kit/kit-tabs'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { useChecklistSection } from '../composables'
import ChecklistAiHelperModal from './checklist-ai-helper-modal.vue'
import ChecklistGroupComponent from './checklist-group.vue'
import ChecklistItemComponent from './checklist-item.vue'
import ChecklistPresetsModal from './checklist-presets-modal.vue'
import ChecklistTabEditDialog from './checklist-tab-edit-dialog.vue'

interface Props {
  section: {
    id: string
    type: 'checklist'
    content: ChecklistSectionContent
  }
  readonly: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'updateSection', value: { id: string, type: 'checklist', content: ChecklistSectionContent }): void
}>()

const {
  items,
  groups,
  tabs,
  activeTab,
  tabItems,
  currentTabConfig,
  progress,
  completionFilter,
  cycleCompletionFilter,
  searchQuery,
  currentTabGroups,
  currentTabUngroupedItems,
  itemsByGroupId,
  hasItemsInCurrentTab,
  addItem,
  updateItem,
  deleteItem,
  addGroup,
  deleteGroup,
  updateGroup,
  addTab,
  updateTab,
  deleteTab,
  applyPreset,
} = useChecklistSection(props, emit)

const newUngroupedItemText = ref('')
const newUngroupedItemInputRef = ref<HTMLInputElement | null>(null)
const isPresetsModalOpen = ref(false)
const isAiHelperModalOpen = ref(false)
const isTabEditDialogOpen = ref(false)
const isNewTab = ref(false)
const editingTab = ref<ChecklistTabConfig | null>(null)

watch(activeTab, () => {
  newUngroupedItemText.value = ''
})

function onGroupItemsUpdate(groupId: string, updatedGroupItems: ChecklistItem[]) {
  const updatedMap = new Map(updatedGroupItems.map(item => [item.id, item]))
  items.value = items.value.map((item) => {
    if (item.groupId === groupId && updatedMap.has(item.id)) {
      return updatedMap.get(item.id)!
    }

    return item
  })
}
function onUngroupedItemsUpdate(newUngroupedItems: ChecklistItem[]) {
  const otherItems = items.value.filter(i => i.groupId || i.type !== activeTab.value)
  items.value = [...newUngroupedItems, ...otherItems]
}
function onAddUngroupedItem() {
  if (newUngroupedItemText.value.trim()) {
    addItem(newUngroupedItemText.value, activeTab.value)
    newUngroupedItemText.value = ''
    newUngroupedItemInputRef.value?.focus()
  }
}
function openNewTabDialog() {
  editingTab.value = null
  isNewTab.value = true
  isTabEditDialogOpen.value = true
}
function openEditTabDialog() {
  editingTab.value = currentTabConfig.value
  isNewTab.value = false
  isTabEditDialogOpen.value = true
}
function handleTabSave(tab: { id: string, name: string, icon: string }) {
  if (isNewTab.value) {
    addTab(tab)
  }
  else {
    updateTab(tab)
  }
}
async function handleNavigateToItem(payload: { itemId: string, tabId: ChecklistTab }) {
  activeTab.value = payload.tabId
  searchQuery.value = ''
  completionFilter.value = 'all'

  await nextTick()
  const el = document.querySelector(`[data-checklist-item-id="${payload.itemId}"]`) as HTMLElement | null

  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.add('is-ai-highlighted')
    setTimeout(() => {
      el.classList.remove('is-ai-highlighted')
    }, 2500)
  }
}
</script>

<template>
  <div class="checklist-section async-content-reveal">
    <!-- Шапка вкладок с кнопками создания/настройки -->
    <div class="tabs-header-wrapper">
      <div class="tabs-control">
        <KitTabs v-model="activeTab" :items="tabItems">
          <template v-if="!readonly" #header-actions>
            <div class="tab-management-actions" role="group" aria-label="Управление вкладками">
              <KitTooltip text="Добавить новую вкладку">
                <button
                  type="button"
                  class="tab-action-btn"
                  aria-label="Добавить новую вкладку"
                  @click="openNewTabDialog"
                >
                  <Icon icon="mdi:tab-plus" />
                </button>
              </KitTooltip>
              <KitTooltip v-if="currentTabConfig?.isCustom" text="Настроить активную вкладку">
                <button
                  type="button"
                  class="tab-action-btn"
                  aria-label="Настроить активную вкладку"
                  @click="openEditTabDialog"
                >
                  <Icon icon="mdi:dots-vertical" />
                </button>
              </KitTooltip>
            </div>
          </template>
          <template #[activeTab]>
            <div class="tab-content-wrapper">
              <!-- Панель действий -->
              <div v-if="hasItemsInCurrentTab || !props.readonly" class="actions-panel">
                <KitInput
                  v-model="searchQuery"
                  placeholder="Поиск по задачам, ценам, тегам..."
                  icon="mdi:magnify"
                  size="sm"
                  class="search-input"
                />
                <div class="action-controls">
                  <KitBtn
                    v-if="items.length > 0"
                    variant="tonal"
                    size="sm"
                    icon="mdi:sparkles"
                    aria-label="Проверить место или фото по чек-листу с помощью ИИ"
                    data-kit-tooltip
                    @click="isAiHelperModalOpen = true"
                  >
                    <span class="btn-text">Проверить место</span>
                  </KitBtn>

                  <KitBtn
                    v-if="!readonly"
                    variant="subtle"
                    size="sm"
                    icon="mdi:playlist-star"
                    aria-label="Шаблоны и пресеты"
                    data-kit-tooltip
                    @click="isPresetsModalOpen = true"
                  >
                    <span class="btn-text">Пресеты</span>
                  </KitBtn>

                  <KitBtn
                    :variant="completionFilter === 'all' ? 'subtle' : 'tonal'"
                    size="sm"
                    :icon="completionFilter === 'pending' ? 'mdi:eye-off-outline' : completionFilter === 'completed' ? 'mdi:check-all' : 'mdi:eye-outline'"
                    :aria-label="completionFilter === 'all' ? 'Все задачи. Нажмите, чтобы скрыть выполненные' : completionFilter === 'pending' ? 'Невыполненные. Нажмите, чтобы показать выполненные' : 'Только выполненные. Нажмите, чтобы показать все задачи'"
                    data-kit-tooltip
                    @click="cycleCompletionFilter"
                  >
                    <span class="btn-text">{{ completionFilter === 'all' ? 'Все' : completionFilter === 'pending' ? 'Скрыть готовые' : 'Показать готовые' }}</span>
                  </KitBtn>

                  <KitBtn
                    v-if="!readonly"
                    variant="tonal"
                    size="sm"
                    icon="mdi:playlist-plus"
                    aria-label="Добавить группу задач"
                    data-kit-tooltip
                    @click="addGroup(activeTab)"
                  >
                    <span class="btn-text">Добавить группу</span>
                  </KitBtn>
                </div>
              </div>

              <!-- Прогресс-бар -->
              <div v-if="hasItemsInCurrentTab || !props.readonly" class="progress-container">
                <div class="progress-bar-container">
                  <div class="progress-bar" :style="{ width: `${progress}%` }" />
                </div>
                <span class="progress-text">{{ progress }}%</span>
              </div>

              <!-- Содержимое: группы и задачи (отображается только если есть контент) -->
              <div v-if="currentTabGroups.length > 0 || currentTabUngroupedItems.length > 0" class="checklist-content">
                <draggable
                  v-if="!readonly && currentTabGroups.length > 0"
                  :model-value="currentTabGroups"
                  item-key="id"
                  handle=".drag-handle-group"
                  ghost-class="ghost-item"
                  class="groups-list"
                  @update:model-value="groups = $event"
                >
                  <template #item="{ element: group }">
                    <ChecklistGroupComponent
                      :group="group"
                      :items="itemsByGroupId[group.id] || []"
                      :readonly="readonly"
                      @update:group="updateGroup"
                      @update:items="onGroupItemsUpdate(group.id, $event)"
                      @delete="deleteGroup(group.id)"
                      @add-item="text => addItem(text, activeTab, group.id)"
                    />
                  </template>
                </draggable>
                <div v-else-if="currentTabGroups.length > 0" class="groups-list">
                  <ChecklistGroupComponent
                    v-for="group in currentTabGroups"
                    :key="group.id"
                    :group="group"
                    :items="itemsByGroupId[group.id] || []"
                    :readonly="readonly"
                    @update:group="updateGroup"
                    @update:items="onGroupItemsUpdate(group.id, $event)"
                    @delete="deleteGroup(group.id)"
                    @add-item="text => addItem(text, activeTab, group.id)"
                  />
                </div>

                <!-- Задачи без группы -->
                <div v-if="currentTabUngroupedItems.length > 0 || (!readonly && currentTabGroups.length > 0)">
                  <KitDivider v-if="currentTabGroups.length > 0" class="group-divider">
                    Прочие задачи
                  </KitDivider>
                  <div class="ungrouped-wrapper">
                    <draggable
                      v-if="!readonly"
                      :model-value="currentTabUngroupedItems"
                      item-key="id"
                      handle=".drag-handle"
                      ghost-class="ghost-item"
                      class="ungrouped-items-list"
                      @update:model-value="onUngroupedItemsUpdate"
                    >
                      <template #item="{ element: item }">
                        <ChecklistItemComponent
                          :item="item"
                          :readonly="readonly"
                          @update:item="updateItem"
                          @delete="deleteItem(item.id)"
                        />
                      </template>
                    </draggable>
                    <div v-else class="ungrouped-items-list">
                      <ChecklistItemComponent
                        v-for="item in currentTabUngroupedItems"
                        :key="item.id"
                        :item="item"
                        :readonly="readonly"
                        @update:item="updateItem"
                        @delete="deleteItem(item.id)"
                      />
                    </div>
                    <form
                      v-if="!readonly"
                      class="add-item-form"
                      :class="{ 'has-items': currentTabUngroupedItems.length > 0 }"
                      @submit.prevent="onAddUngroupedItem"
                    >
                      <input
                        ref="newUngroupedItemInputRef"
                        v-model="newUngroupedItemText"
                        type="text"
                        placeholder="Добавить прочую задачу..."
                        class="add-item-input"
                      >
                      <KitBtn type="submit" size="sm" :disabled="!newUngroupedItemText.trim()">
                        Добавить
                      </KitBtn>
                    </form>
                  </div>
                </div>
              </div>

              <!-- Состояние отсутствия задач -->
              <div v-else class="empty-state">
                <Icon icon="mdi:clipboard-check-outline" class="empty-icon" />
                <p v-if="searchQuery">
                  По вашему запросу ничего не найдено.
                </p>
                <p v-else-if="completionFilter === 'pending' && (items.filter(i => i.type === activeTab)).length > 0">
                  Все задачи выполнены!
                </p>
                <p v-else-if="completionFilter === 'completed' && (items.filter(i => i.type === activeTab)).length > 0">
                  Пока нет выполненных задач.
                </p>
                <p v-else>
                  В этой вкладке пока нет задач.
                </p>
                <div v-if="!readonly && !searchQuery" class="empty-state-actions">
                  <KitBtn variant="tonal" icon="mdi:playlist-star" @click="isPresetsModalOpen = true">
                    Выбрать готовый набор
                  </KitBtn>
                  <KitBtn variant="tonal" icon="mdi:playlist-plus" @click="addGroup(activeTab)">
                    Добавить группу
                  </KitBtn>
                </div>
              </div>
            </div>
          </template>
        </KitTabs>
      </div>
    </div>

    <!-- Модальные окна -->
    <ChecklistPresetsModal
      v-model:visible="isPresetsModalOpen"
      :current-tab="activeTab"
      @select="applyPreset"
    />

    <ChecklistTabEditDialog
      v-model:visible="isTabEditDialogOpen"
      :tab="editingTab"
      :is-new="isNewTab"
      @save="handleTabSave"
      @delete="deleteTab"
    />

    <ChecklistAiHelperModal
      v-model:visible="isAiHelperModalOpen"
      :items="items"
      :groups="groups"
      :tabs="tabs"
      :readonly="readonly"
      @update:item="updateItem"
      @navigate-to-item="handleNavigateToItem"
    />
  </div>
</template>

<style scoped lang="scss">
.checklist-section {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  z-index: 6;
}

.tabs-header-wrapper {
  position: relative;
  display: flex;
  align-items: flex-start;
  width: 100%;
}

.tabs-control {
  flex-grow: 1;
  min-width: 0;
}

.tab-management-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.tab-action-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: var(--r-s);
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  color: var(--fg-secondary-color);
  cursor: pointer;
  font-size: 1.1rem;
  transition: all 0.2s ease;

  &:hover {
    background: var(--bg-hover-color);
    color: var(--fg-primary-color);
    border-color: var(--border-primary-color);
  }
}

.tab-content-wrapper {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  margin-top: 4px;
}

.group-divider {
  margin: 16px 0 8px;
}

.actions-panel {
  display: flex;
  flex-wrap: nowrap;
  gap: 0.5rem;
  align-items: center;
  width: 100%;
}

.search-input {
  flex: 1 1 auto;
  min-width: 0;
}

.action-controls {
  display: flex;
  flex-wrap: nowrap;
  gap: 0.375rem;
  align-items: center;
  flex-shrink: 0;
}

@include media-down(sm) {
  .actions-panel {
    gap: 0.375rem;
  }

  .action-controls {
    gap: 0.25rem;

    .btn-text {
      display: none;
    }

    :deep(.kit-btn) {
      padding: 0.375rem !important;
      min-width: 36px !important;
      height: 36px !important;
      justify-content: center !important;

      .kit-btn-content {
        gap: 0 !important;
      }
    }
  }
}

.progress-container {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.progress-bar-container {
  flex-grow: 1;
  height: 14px;
  background-color: var(--bg-tertiary-color);
  border-radius: var(--r-full);
  overflow: hidden;
}

.progress-bar {
  height: 100%;
  background-color: var(--fg-success-color);
  border-radius: var(--r-full);
  transition: width 0.3s ease;
}

.progress-text {
  color: var(--fg-secondary-color);
  font-size: 0.85rem;
  font-weight: 600;
}

.checklist-content {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 1.5rem;
}

.groups-list,
.ungrouped-items-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.ungrouped-wrapper {
  display: flex;
  flex-direction: column;
  background-color: var(--bg-secondary-color);
  border-radius: var(--r-m);
  padding: 0.5rem;
  border: 1px solid var(--border-secondary-color);
}

.add-item-form {
  display: flex;
  gap: 0.5rem;
  padding: 0.25rem;

  &.has-items {
    border-top: 1px solid var(--border-secondary-color);
    margin-top: 8px;
    padding-top: 8px;
  }
}

.add-item-input {
  flex-grow: 1;
  border: none;
  background: transparent;
  color: var(--fg-primary-color);
  font-size: 0.9rem;
  padding: 0.25rem;
  &:focus {
    outline: none;
  }
}

.ghost-item {
  opacity: 0.5;
  background: var(--bg-accent-overlay-color);
  border-radius: var(--r-m);
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 2.5rem 1rem;
  margin-top: 1rem;
  text-align: center;
  color: var(--fg-tertiary-color);
  background-color: var(--bg-secondary-color);
  border-radius: var(--r-m);
  border: 2px dashed var(--border-secondary-color);
}

.empty-icon {
  font-size: 3rem;
  margin-bottom: 0.75rem;
}

.empty-state-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
  margin-top: 16px;
}
</style>
