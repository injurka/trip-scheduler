<script setup lang="ts">
import type { SortMode } from '../composables/use-notes-section'
import type { KitDropdownItem } from '~/components/01.kit/kit-dropdown'
import type { NoteType } from '~/shared/services/api/model/types'
import { Icon } from '@iconify/vue'
import { onKeyStroke, useClipboard, useStorage, useTimeoutFn, useWindowSize } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { KitSlider } from '~/components/01.kit/kit-slider'
import { ErrorPlaceholder } from '~/components/02.shared/error-placeholder'
import { useRequest } from '~/plugins/request'
import { useConnectivity } from '~/shared/lib/connectivity'
import { lazyComponent } from '~/shared/lib/lazy-component'
import { resolveApiUrl } from '~/shared/lib/url'
import { useOfflineStore } from '~/shared/store/offline.store'
import { useNotesSection } from '../composables/use-notes-section'
import { toggleMarkdownChecklistTask } from '../lib/markdown-checklist'
import NoteBreadcrumbs from './components/note-breadcrumbs.vue'
import NotesLibrary from './components/notes-library.vue'
import NotesTree from './components/notes-tree.vue'
import CommandPaletteDialog from './dialogs/command-palette-dialog.vue'
import CreateNoteDialog from './dialogs/create-note-dialog.vue'
import NotesGalleryDialog from './dialogs/notes-gallery-dialog.vue'
import NotesSkeleton from './notes-skeleton.vue'

interface TripSection {
  tripId: string
  [key: string]: unknown
}
interface Props {
  section: TripSection
  readonly: boolean
}
interface ExcalidrawEditorInstance {
  exportImage: (format: 'png' | 'svg', title?: string) => Promise<void>
}
type NoteAction = 'copy' | 'image' | 'markdown' | 'png' | 'svg'

const props = defineProps<Props>()

const { width } = useWindowSize()
const { copy } = useClipboard()
const noteWidthPercent = useStorage('trip-notes:width-percent', 100)
const { isPending: showNoteWidthPercent, start: showNoteWidthTemporarily } = useTimeoutFn(() => {}, 800, { immediate: false })
const { isOnline } = useConnectivity()
const offlineStore = useOfflineStore()
const sidebarId = useId()
const treeId = useId()

const NoteEditorExcalidraw = lazyComponent(() => import('./components/note-editor-excalidraw.vue'), { showLoader: true })
const NoteEditorMd = lazyComponent(() => import('./components/note-editor-md.vue'), { showLoader: true })
const isInitialLoading = ref(true)
const isSidebarOpen = ref(true)
const collapsedFolders = ref(new Set<string>())
const isFullscreen = ref(false)
const isCommandPaletteOpen = ref(false)
const excalidrawRef = ref<ExcalidrawEditorInstance | null>(null)
const editorBodyRef = ref<HTMLElement | null>(null)
const isCreateDialogOpen = ref(false)
const createType = ref<NoteType>('markdown')
const createParentId = ref<string | null>(null)
const dataviewRefreshKey = ref(0)
let dataviewRefreshTimer: ReturnType<typeof setTimeout> | undefined
const isGalleryOpen = ref(false)
const isUploadingPastedImage = ref(false)
const createItems: KitDropdownItem<NoteType>[] = [
  { value: 'markdown', label: 'Новая заметка', icon: 'mdi:file-document-plus-outline' },
  { value: 'folder', label: 'Новая папка', icon: 'mdi:folder-plus-outline' },
  { value: 'excalidraw', label: 'Новый скетч', icon: 'mdi:draw-pen' },
]
const sortItems: KitDropdownItem<SortMode>[] = [
  { value: 'manual', label: 'Вручную', icon: 'mdi:hand-back-right-outline' },
  { value: 'name', label: 'По имени', icon: 'mdi:sort-alphabetical-variant' },
  { value: 'date', label: 'По дате изменения', icon: 'mdi:clock-outline' },
]

const isOfflineUnavailable = computed(() => {
  if (isOnline.value)
    return false

  const entry = offlineStore.savedTrips[props.section.tripId]

  return !entry || entry.notes === undefined
})
const tripIdRef = computed(() => props.section.tripId)
const readonlyRef = computed(() => props.readonly)

const {
  notes,
  notesTree,
  flatFiles,
  libraryItems,
  libraryPath,
  activeNotePath,
  browseFolder,
  activeNote,
  activeNoteId,
  navigateToNote,
  noteHref,
  saveStatus,
  sortMode,
  fetchNotes,
  fetchImagesUsage,
  createNote,
  updateNote,
  saveContent,
  flushPendingSave,
  deleteNote,
  applyListUpdate,
  imageUsage,
} = useNotesSection(tripIdRef, readonlyRef)

const isMobile = computed(() => width.value <= 768)
const folderIds = computed(() => notes.value.filter(note => note.type === 'folder').map(note => note.id))
const hasExpandedFolders = computed(() => folderIds.value.some(id => !collapsedFolders.value.has(id)))
const toggleFoldersLabel = computed(() => hasExpandedFolders.value ? 'Свернуть всё' : 'Развернуть всё')
const noteWidthScale = computed(() => noteWidthPercent.value / 100)
const isSketch = computed(() => activeNote.value?.type === 'excalidraw')
const sidebarLabel = computed(() => isSidebarOpen.value ? 'Скрыть дерево файлов' : 'Показать дерево файлов')
const noteActions = computed((): KitDropdownItem<NoteAction>[] => {
  const actions: KitDropdownItem<NoteAction>[] = [{ value: 'copy', label: 'Скопировать ссылку', icon: 'mdi:link-variant' }]

  if (isSketch.value) {
    actions.push({ value: 'png', label: 'Скачать скетч как PNG', icon: 'mdi:download-outline' }, { value: 'svg', label: 'Скачать скетч как SVG', icon: 'mdi:download-outline' })
  }
  else {
    if (!props.readonly)
      actions.push({ value: 'image', label: 'Вставить фото', icon: 'mdi:image-plus-outline' })

    actions.push({ value: 'markdown', label: 'Скачать .md', icon: 'mdi:download-outline' })
  }

  return actions
})

watch(activeNoteId, (id) => {
  flushPendingSave()

  for (const folder of activeNotePath.value)
    collapsedFolders.value.delete(folder.id)

  if (isMobile.value && id)
    isSidebarOpen.value = false

  if (!id)
    isFullscreen.value = false

  nextTick(() => {
    if (editorBodyRef.value) {
      editorBodyRef.value.scrollTop = 0
    }
  })
})
watch(() => libraryPath.value.at(-1)?.id, () => {
  if (!activeNoteId.value && editorBodyRef.value)
    editorBodyRef.value.scrollTop = 0
})
watch(() => notes.value.map(note => [note.id, note.content]), () => {
  if (dataviewRefreshTimer)
    clearTimeout(dataviewRefreshTimer)

  dataviewRefreshTimer = setTimeout(() => {
    dataviewRefreshKey.value += 1
  }, 120)
})

function openCreateDialog(type: NoteType, parentId: string | null = null): void {
  createType.value = type
  createParentId.value = parentId
  isCreateDialogOpen.value = true
}
function handleCreate(title: string): void {
  createNote({ title, type: createType.value, parentId: createParentId.value })
}
function openGallery(): void {
  fetchImagesUsage()
  isGalleryOpen.value = true
}
function handleInsertImage(markdownSnippet: string): void {
  if (!activeNote.value || activeNote.value.type !== 'markdown') {
    useToast().info('Откройте markdown-заметку, чтобы вставить изображение')

    return
  }

  const current = activeNote.value.content ?? ''
  const newContent = `${current}\n${markdownSnippet}`
  saveContent(activeNote.value.id, newContent)
}
async function handlePasteImage(file: File) {
  if (props.readonly)
    return

  isUploadingPastedImage.value = true
  const toast = useToast()

  await useRequest({
    key: `notes:upload-paste:${Date.now()}`,
    fn: db => db.files.uploadFile(
      file,
      props.section.tripId,
      'trip',
      'notes',
    ),
    onSuccess: (data) => {
      if (data) {
        const url = resolveApiUrl(data.variants?.large ?? data.url)
        const markdownSnippet = `![image](${url})`
        handleInsertImage(markdownSnippet)
        toast.success('Изображение загружено')
      }

      isUploadingPastedImage.value = false
    },
    onError: ({ error }) => {
      toast.error(`Ошибка загрузки изображения: ${error.customMessage}`)
    },
  })
}
function selectNote(id: string): void {
  void navigateToNote(id)

  if (isMobile.value)
    isSidebarOpen.value = false
}
function toggleFolder(id: string): void {
  if (!collapsedFolders.value.delete(id))
    collapsedFolders.value.add(id)
}
function toggleAllFolders(): void {
  collapsedFolders.value = new Set(hasExpandedFolders.value ? folderIds.value : [])
}
function setNoteWidth(value: number): void {
  noteWidthPercent.value = value
  showNoteWidthTemporarily()
}
function openFolder(id: string | null): void {
  if (isMobile.value)
    isSidebarOpen.value = false

  void browseFolder(id)
}
function toggleChecklistTask(payload: { noteId: string, lineIndex: number }): void {
  if (props.readonly)
    return

  const note = notes.value.find(item => item.id === payload.noteId)

  if (!note || note.type !== 'markdown')
    return

  const updatedContent = toggleMarkdownChecklistTask(note.content, payload.lineIndex)

  if (updatedContent !== note.content)
    saveContent(note.id, updatedContent)
}
function copyDirectLink(): void {
  if (!activeNoteId.value)
    return

  const url = new URL(noteHref(activeNoteId.value), window.location.href)
  copy(url.toString())
  useToast().success('Ссылка на заметку скопирована')
}
function exportMarkdown(): void {
  if (!activeNote.value || activeNote.value.type !== 'markdown')
    return

  const content = activeNote.value.content || ''
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${activeNote.value.title}.md`
  a.click()
  URL.revokeObjectURL(url)
}
function exportExcalidraw(format: 'png' | 'svg'): void {
  if (!activeNote.value || !excalidrawRef.value)
    return

  excalidrawRef.value.exportImage(format, activeNote.value.title)
}
function handleNoteAction(action: NoteAction): void {
  switch (action) {
    case 'copy': return copyDirectLink()
    case 'image': return openGallery()
    case 'markdown': return exportMarkdown()
    case 'png':
    case 'svg': return exportExcalidraw(action)
  }
}

onKeyStroke('Escape', () => {
  if (isFullscreen.value)
    isFullscreen.value = false
})
onKeyStroke('p', (e) => {
  if (e.metaKey || e.ctrlKey) {
    e.preventDefault()
    isCommandPaletteOpen.value = true
  }
})

onMounted(async () => {
  try {
    await fetchNotes()
  }
  finally {
    isInitialLoading.value = false
  }
})
onBeforeUnmount(() => {
  if (dataviewRefreshTimer)
    clearTimeout(dataviewRefreshTimer)

  flushPendingSave()
})
</script>

<template>
  <NotesSkeleton v-if="isInitialLoading && !isOfflineUnavailable" :readonly="readonly" />

  <div v-else class="notes-section">
    <div v-if="isOfflineUnavailable" class="notes-offline-placeholder">
      <ErrorPlaceholder
        title="Недоступно офлайн"
        message="Заметки не были сохранены для работы без подключения к сети"
      />
    </div>

    <template v-else>
      <Teleport to="body" :disabled="!isFullscreen">
        <div class="notes-layout async-content-reveal" :class="{ 'is-fullscreen': isFullscreen }">
          <button
            v-if="isMobile && isSidebarOpen"
            class="sidebar-overlay"
            type="button"
            aria-label="Закрыть дерево файлов"
            @click="isSidebarOpen = false"
          />

          <aside
            v-show="isSidebarOpen"
            :id="sidebarId"
            class="notes-sidebar"
            aria-label="Дерево файлов"
          >
            <div class="sidebar-header">
              <span class="sidebar-title">Файлы</span>
              <KitBtn
                v-if="folderIds.length > 0"
                :icon="hasExpandedFolders ? 'mdi:chevron-double-up' : 'mdi:chevron-double-down'"
                variant="text"
                color="secondary"
                size="sm"
                :aria-label="toggleFoldersLabel"
                :aria-controls="treeId"
                data-kit-tooltip
                @click="toggleAllFolders"
              />
              <KitDropdown v-model="sortMode" align="end" :items="sortItems">
                <template #trigger>
                  <KitBtn
                    icon="mdi:sort-variant"
                    variant="text"
                    color="secondary"
                    size="sm"
                    aria-label="Сортировка файлов"
                    data-kit-tooltip
                  />
                </template>
              </KitDropdown>
              <KitBtn
                v-if="!readonly"
                icon="mdi:image-multiple-outline"
                variant="text"
                color="secondary"
                size="sm"
                aria-label="Галерея изображений"
                data-kit-tooltip
                @click="openGallery"
              />
              <KitDropdown
                v-if="!readonly"
                align="end"
                :items="createItems"
                @update:model-value="openCreateDialog"
              >
                <template #trigger>
                  <KitBtn
                    icon="mdi:plus"
                    variant="text"
                    color="secondary"
                    size="sm"
                    aria-label="Создать файл или папку"
                    data-kit-tooltip
                  />
                </template>
              </KitDropdown>
              <KitBtn
                icon="mdi:close"
                variant="text"
                color="secondary"
                size="sm"
                aria-label="Закрыть панель файлов"
                data-kit-tooltip
                @click="isSidebarOpen = false"
              />
            </div>

            <div :id="treeId" class="tree-wrapper">
              <NotesTree
                :nodes="notesTree"
                :active-id="activeNoteId"
                :collapsed-folders="collapsedFolders"
                :readonly="readonly"
                :sort-mode="sortMode"
                :parent-id="null"
                @select="selectNote"
                @toggle-folder="toggleFolder"
                @create-in="(parentId, type) => openCreateDialog(type, parentId)"
                @delete="deleteNote"
                @rename="(id, title) => updateNote(id, { title })"
                @update-color="(id, color) => updateNote(id, { color })"
                @update-list="applyListUpdate"
              />
              <p v-if="notesTree.length === 0" class="empty-tree">
                Здесь пока нет файлов
              </p>
            </div>
          </aside>

          <section class="notes-pane" aria-label="Заметки путешествия" :inert="isMobile && isSidebarOpen">
            <div v-if="activeNote" class="editor-header">
              <div class="editor-header-left">
                <KitBtn
                  icon="mdi:arrow-left"
                  variant="text"
                  color="secondary"
                  size="sm"
                  aria-label="Вернуться в библиотеку"
                  data-kit-tooltip
                  @click="openFolder(activeNote.parentId)"
                >
                  <span class="library-back-label">Библиотека</span>
                </KitBtn>
                <KitBtn
                  icon="mdi:page-layout-sidebar-left"
                  :variant="isSidebarOpen ? 'tonal' : 'text'"
                  :color="isSidebarOpen ? 'primary' : 'secondary'"
                  size="sm"
                  class="sidebar-toggle"
                  :aria-label="sidebarLabel"
                  :aria-expanded="isSidebarOpen"
                  :aria-controls="sidebarId"
                  data-kit-tooltip
                  @click="isSidebarOpen = !isSidebarOpen"
                />
                <h1 v-if="isSketch" class="sketch-title">
                  {{ activeNote.title }}
                </h1>
              </div>

              <div class="editor-header-actions">
                <div v-if="!readonly" class="save-status-indicator" role="status">
                  <template v-if="isUploadingPastedImage">
                    <Icon icon="mdi:loading" class="spin status-icon text-accent" /><span>Загрузка…</span>
                  </template>
                  <template v-else-if="saveStatus === 'saving'">
                    <Icon icon="mdi:loading" class="spin status-icon text-accent" /><span>Сохраняется…</span>
                  </template>
                  <template v-else-if="saveStatus === 'pending'">
                    <Icon icon="mdi:pencil-outline" class="status-icon" /><span>Изменено</span>
                  </template>
                  <template v-else-if="saveStatus === 'error'">
                    <Icon icon="mdi:cloud-alert" class="status-icon text-error" /><span>Ошибка сохранения</span>
                  </template>
                  <template v-else>
                    <Icon icon="mdi:cloud-check-outline" class="status-icon text-success" /><span>Сохранено</span>
                  </template>
                </div>
                <KitBtn
                  icon="mdi:magnify"
                  variant="text"
                  color="secondary"
                  size="sm"
                  aria-label="Поиск по заметкам"
                  data-kit-tooltip
                  @click="isCommandPaletteOpen = true"
                />
                <KitDropdown align="end" :items="noteActions" @update:model-value="handleNoteAction">
                  <template #trigger>
                    <KitBtn
                      icon="mdi:dots-horizontal"
                      variant="text"
                      color="secondary"
                      size="sm"
                      aria-label="Действия с заметкой"
                      data-kit-tooltip
                    />
                  </template>
                </KitDropdown>
                <KitBtn
                  :icon="isFullscreen ? 'mdi:fullscreen-exit' : 'mdi:fullscreen'"
                  variant="text"
                  color="secondary"
                  size="sm"
                  :aria-label="isFullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'"
                  data-kit-tooltip
                  @click="isFullscreen = !isFullscreen"
                />
              </div>
            </div>

            <div ref="editorBodyRef" class="editor-body" :class="{ 'has-sketch': isSketch }">
              <article v-if="activeNote?.type === 'markdown'" class="note-article">
                <header class="note-article-header">
                  <NoteBreadcrumbs v-if="activeNotePath.length" :folders="activeNotePath" @browse="openFolder" />
                  <h1>{{ activeNote.title }}</h1>
                </header>
                <NoteEditorMd
                  :key="activeNote.id"
                  :note-id="activeNote.id"
                  :content="activeNote.content"
                  :readonly="readonly"
                  :dataview-notes="notes"
                  :dataview-refresh-key="dataviewRefreshKey"
                  @update:content="saveContent"
                  @upload-image="handlePasteImage"
                  @select-note="selectNote"
                  @toggle-task="toggleChecklistTask"
                />
              </article>
              <NoteEditorExcalidraw
                v-else-if="activeNote?.type === 'excalidraw'"
                :key="activeNote.id"
                ref="excalidrawRef"
                :note-id="activeNote.id"
                :content="activeNote.content"
                :readonly="readonly"
                @update:content="saveContent"
              />
              <NotesLibrary
                v-else
                :folders="libraryPath"
                :items="libraryItems"
                @search="isCommandPaletteOpen = true"
                @browse="openFolder"
                @select="selectNote"
              >
                <template #sidebar>
                  <KitBtn
                    icon="mdi:page-layout-sidebar-left"
                    :variant="isSidebarOpen ? 'tonal' : 'text'"
                    :color="isSidebarOpen ? 'primary' : 'secondary'"
                    class="sidebar-toggle"
                    :aria-label="sidebarLabel"
                    :aria-expanded="isSidebarOpen"
                    :aria-controls="sidebarId"
                    data-kit-tooltip
                    @click="isSidebarOpen = !isSidebarOpen"
                  />
                </template>
                <template v-if="!readonly" #actions>
                  <KitDropdown
                    align="end"
                    :items="createItems"
                    @update:model-value="type => openCreateDialog(type, libraryPath.at(-1)?.id ?? null)"
                  >
                    <template #trigger>
                      <KitBtn icon="mdi:plus" variant="tonal" color="primary">
                        Создать
                      </KitBtn>
                    </template>
                  </KitDropdown>
                </template>
              </NotesLibrary>
            </div>
            <div v-if="!isMobile && activeNote?.type === 'markdown'" class="note-width-control">
              <span v-if="showNoteWidthPercent" class="note-width-value" aria-hidden="true">
                {{ noteWidthPercent }}%
              </span>
              <KitSlider
                :model-value="noteWidthPercent"
                aria-label="Ширина заметки"
                :min="60"
                :max="250"
                :step="5"
                @update:model-value="setNoteWidth"
              />
            </div>
          </section>
        </div>
      </Teleport>
    </template>

    <CreateNoteDialog
      v-model:visible="isCreateDialogOpen"
      :type="createType"
      :parent-id="createParentId"
      @create="handleCreate"
    />
    <NotesGalleryDialog
      v-model:visible="isGalleryOpen"
      :trip-id="section.tripId"
      :images="imageUsage"
      :readonly="readonly"
      @refresh="fetchImagesUsage"
      @insert-image="handleInsertImage"
    />
    <CommandPaletteDialog v-model:visible="isCommandPaletteOpen" :files="flatFiles" @select="selectNote" />
  </div>
</template>

<style scoped lang="scss">
.notes-section,
.notes-layout,
.notes-pane {
  display: flex;
  flex: 1;
  min-height: 0;
  min-width: 0;
  width: 100%;
  overflow: hidden;
}

.notes-section,
.notes-pane {
  flex-direction: column;
}

.notes-pane,
.notes-sidebar {
  padding-top: var(--notes-content-top, 0px);
}

.notes-pane {
  position: relative;
}

.sidebar-toggle.kit-btn {
  flex: none;
  width: 38px;
  height: 38px;
  padding: 0;
  border-radius: var(--r-full);
  box-shadow: none;

  &:focus-visible {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: -2px;
  }
}

.notes-layout {
  --notes-safe-top: 0px;
  --notes-safe-right: 0px;
  --notes-safe-bottom: 0px;
  --notes-safe-left: 0px;

  position: relative;
  background: var(--bg-primary-color);

  &.is-fullscreen {
    --notes-safe-top: var(--safe-area-inset-top, 0px);
    --notes-safe-right: var(--safe-area-inset-right, 0px);
    --notes-safe-bottom: var(--safe-area-inset-bottom, 0px);
    --notes-safe-left: var(--safe-area-inset-left, 0px);

    position: fixed;
    inset: 0;
    height: var(--visible-height, 100dvh);
    z-index: 995;
  }
}

.sidebar-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  z-index: 40;
}

.notes-sidebar {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  min-height: 0;
  width: clamp(250px, 23vw, 320px);
  border-right: 1px solid var(--border-secondary-color);
  background: var(--bg-secondary-color);
}

.sidebar-header,
.editor-header {
  display: flex;
  align-items: center;
  min-height: calc(50px + var(--notes-safe-top));
  padding-top: var(--notes-safe-top);
  border-bottom: 1px solid var(--border-secondary-color);
  flex-shrink: 0;

  :deep(.kit-btn:focus-visible) {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: -2px;
  }
}

.sidebar-header {
  gap: 2px;
  border-bottom: 0;
  padding-left: calc(10px + var(--notes-safe-left));
  padding-right: 6px;
}

.sidebar-title {
  flex: 1;
  padding-left: 4px;
  font-size: 0.875rem;
  font-weight: 650;
}

.tree-wrapper {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px 8px calc(8px + var(--notes-safe-bottom)) calc(8px + var(--notes-safe-left));
}

.empty-tree {
  margin: 0;
  padding: 8px;
  color: var(--fg-secondary-color);
  font-size: 0.875rem;
}

.editor-header {
  justify-content: space-between;
  gap: 8px;
  padding-left: calc(12px + var(--notes-safe-left));
  padding-right: calc(12px + var(--notes-safe-right));
  background: var(--bg-primary-color);
}

.editor-header-left,
.editor-header-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}

.editor-header-left {
  flex: 1;
  min-width: 0;
}

.editor-header-actions {
  flex-shrink: 0;
}

.sketch-title {
  margin: 0 0 0 8px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 1rem;
}

.save-status-indicator {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-inline: 8px;
  font-size: 0.75rem;
  color: var(--fg-secondary-color);
  white-space: nowrap;

  .status-icon {
    font-size: 1rem;
    flex-shrink: 0;
  }

  .text-success {
    color: var(--fg-success-color);
  }

  .text-accent {
    color: var(--fg-accent-color);
  }

  .text-error {
    color: var(--fg-error-color);
  }
}

.editor-body {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  overflow-x: hidden;
  overscroll-behavior: contain;
  padding: 0 var(--notes-safe-right) var(--notes-safe-bottom) var(--notes-safe-left);

  &.has-sketch {
    overflow: hidden;
  }
}

.note-article {
  width: min(100%, 900px);
  padding: clamp(24px, 4vw, 60px) clamp(18px, 3.5vw, 56px) 48px;
  margin-inline: auto;

  @media (width > 768px) {
    width: min(100%, calc(min(100%, 900px) * v-bind(noteWidthScale)));
  }

  :deep(.ProseMirror[contenteditable='false']) {
    font-size: clamp(1rem, 1.3vw, 1.0625rem);
    line-height: 1.7;
  }
}

.note-width-control {
  position: absolute;
  right: calc(16px + var(--notes-safe-right));
  bottom: calc(12px + var(--notes-safe-bottom));
  z-index: 1;
  width: 96px;
  opacity: 0.55;

  &:hover,
  &:has(:deep(.kit-slider-thumb:focus-visible)),
  &:has(.note-width-value) {
    opacity: 1;
  }

  :deep(.kit-slider-track) {
    height: 3px;
  }

  :deep(.kit-slider-thumb) {
    width: 12px;
    height: 12px;
  }

  :deep(.kit-slider-thumb:focus-visible) {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: 2px;
  }
}

.note-width-value {
  position: absolute;
  right: 0;
  bottom: 100%;
  color: var(--fg-primary-color);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.note-article-header {
  margin-bottom: 24px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--border-secondary-color);

  h1 {
    margin: 8px 0 0;
    font: 650 clamp(1.7rem, 3.2vw, 2.8rem) / 1.15 var(--font-accent);
    letter-spacing: -0.035em;
    overflow-wrap: anywhere;
  }
}

.notes-offline-placeholder {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 24px 16px;
  padding-top: calc(24px + var(--notes-content-top, 0px));
  overflow-y: auto;
}

@media (max-width: 768px) {
  .notes-sidebar {
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 50;
    width: min(320px, 90%);
    box-shadow: var(--s-xl);
  }

  .editor-header {
    padding-left: calc(6px + var(--notes-safe-left));
    padding-right: calc(6px + var(--notes-safe-right));
  }

  .library-back-label,
  .save-status-indicator span {
    position: absolute;
    width: 1px;
    height: 1px;
    clip-path: inset(50%);
    overflow: hidden;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.spin {
  animation: spin 1s linear infinite;
}
</style>
