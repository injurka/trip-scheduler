<script setup lang="ts">
import type { DocumentFile, DocumentFolder } from '../../models/types'
import { Icon } from '@iconify/vue'
import { folderPath } from '@injurka/type-utils'
import { useStorage } from '@vueuse/core'
import { computed, nextTick, ref, watch } from 'vue'
import { getFileTypeInfo } from '../../constants'

interface Props {
  folders: DocumentFolder[]
  documents: DocumentFile[]
  currentFolderId: string | null
  selectedDocumentId?: string
  readonly: boolean
  storageKey: string
  compact?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'selectFolder', id: string | null): void
  (e: 'selectDocument', doc: DocumentFile): void
  (e: 'createFolder', name: string): void
  (e: 'updateFolder', folder: DocumentFolder): void
  (e: 'deleteFolder', id: string): void
}>()

const expanded = useStorage<string[]>(computed(() => `document-tree:${props.storageKey}`), [])

const query = ref('')
const newName = ref('')
const editName = ref('')
const parentId = ref('')
const editor = ref<'create' | 'settings' | null>(null)
const editorInput = ref<HTMLInputElement>()
const searchInput = ref<HTMLInputElement>()

const needle = computed(() => query.value.trim().toLocaleLowerCase())
const selectedFolder = computed(() => props.folders.find(f => f.id === props.currentFolderId))
const childrenByParent = computed(() => {
  const map = new Map<string | null, DocumentFolder[]>()

  for (const folder of props.folders) {
    const parent = folder.parentId ?? null
    const children = map.get(parent) ?? []
    children.push(folder)
    map.set(parent, children)
  }

  return map
})
const documentsByParent = computed(() => {
  const folderIds = new Set(props.folders.map(f => f.id))
  const map = new Map<string | null, DocumentFile[]>()

  for (const document of props.documents) {
    const parent = document.folderId && folderIds.has(document.folderId) ? document.folderId : null
    const children = map.get(parent) ?? []
    children.push(document)
    map.set(parent, children)
  }

  return map
})
const expandedIds = computed(() => new Set(expanded.value))
const rows = computed(() => {
  const result: Array<{ key: string, depth: number, folder?: DocumentFolder, document?: DocumentFile, hasChildren?: boolean }> = []
  const visited = new Set<string>()
  const matching = new Set<string>()

  if (needle.value) {
    for (const folder of props.folders.filter(f => f.name.toLocaleLowerCase().includes(needle.value)))
      folderPath(props.folders, folder.id).forEach(f => matching.add(f.id))

    for (const doc of props.documents.filter(matchesDocument))
      folderPath(props.folders, doc.folderId).forEach(f => matching.add(f.id))
  }

  const visibleChildFolders = (parent: string | null) => (childrenByParent.value.get(parent) ?? []).filter(f => !needle.value || matching.has(f.id))
  const visibleChildDocuments = (parent: string | null) => (documentsByParent.value.get(parent) ?? []).filter(matchesDocument)

  function visit(parent: string | null, depth: number) {
    for (const folder of visibleChildFolders(parent)) {
      if (visited.has(folder.id))
        continue

      visited.add(folder.id)
      const hasChildren = visibleChildFolders(folder.id).length > 0 || visibleChildDocuments(folder.id).length > 0
      result.push({ key: `folder:${folder.id}`, folder, depth, hasChildren })

      if (needle.value || expandedIds.value.has(folder.id))
        visit(folder.id, depth + 1)
    }

    for (const document of visibleChildDocuments(parent))
      result.push({ key: `file:${document.id}`, document, depth })
  }
  visit(null, 0)

  return result
})
const destinations = computed(() => props.folders.filter(f => !folderPath(props.folders, f.id).some(p => p.id === props.currentFolderId)).map(f => ({ ...f, path: folderPath(props.folders, f.id).map(p => p.name).join(' / ') })))
const settingsChanged = computed(() => !!editName.value.trim() && (editName.value.trim() !== selectedFolder.value?.name || (parentId.value || null) !== (selectedFolder.value?.parentId ?? null)))

watch(selectedFolder, (folder) => {
  editName.value = folder?.name ?? ''
  parentId.value = folder?.parentId ?? ''
}, { immediate: true })
watch(() => folderPath(props.folders, props.currentFolderId).map(folder => folder.id).join('/'), () => {
  expanded.value = [...new Set([...expanded.value, ...folderPath(props.folders, props.currentFolderId).map(f => f.id)])]
}, { immediate: true })
watch(() => props.currentFolderId, () => {
  editor.value = null
})
watch(() => props.readonly, (readonly) => {
  if (readonly)
    editor.value = null
})

function matchesDocument(doc: DocumentFile) {
  return !needle.value || `${doc.title ?? ''} ${doc.originalName}`.toLocaleLowerCase().includes(needle.value)
}
function isExpanded(id: string) {
  return !!needle.value || expandedIds.value.has(id)
}
function toggle(id: string) {
  if (!needle.value)
    expanded.value = expandedIds.value.has(id) ? expanded.value.filter(value => value !== id) : [...expanded.value, id]
}
function selectFolder(id: string | null) {
  if (id && !expandedIds.value.has(id))
    expanded.value = [...expanded.value, id]

  emit('selectFolder', id)
}
function fileIcon(doc: DocumentFile) {
  return getFileTypeInfo(doc.originalName.split('.').at(-1) ?? '').icon
}
async function openEditor(mode: 'create' | 'settings') {
  if (editor.value === mode) {
    editor.value = null

    return
  }

  if (mode === 'settings') {
    editName.value = selectedFolder.value?.name ?? ''
    parentId.value = selectedFolder.value?.parentId ?? ''
  }
  else {
    newName.value = ''
  }

  editor.value = mode
  await nextTick()
  editorInput.value?.focus()
  editorInput.value?.select()
}
function create() {
  if (newName.value.trim()) {
    emit('createFolder', newName.value.trim())

    if (props.currentFolderId && !expandedIds.value.has(props.currentFolderId))
      expanded.value = [...expanded.value, props.currentFolderId]

    query.value = ''
    newName.value = ''
    editor.value = null
  }
}
function save() {
  if (selectedFolder.value && settingsChanged.value) {
    emit('updateFolder', { ...selectedFolder.value, name: editName.value.trim(), parentId: parentId.value || null })
    editor.value = null
  }
}
function clearSearch() {
  query.value = ''
  searchInput.value?.focus()
}
</script>

<template>
  <nav class="documents-tree" :class="{ 'is-compact': compact }" aria-label="Папки и файлы документов">
    <div class="tree-tools">
      <div class="tree-search">
        <Icon icon="mdi:magnify" class="search-icon" aria-hidden="true" />
        <input
          ref="searchInput"
          v-model="query"
          type="search"
          aria-label="Найти папку или файл"
          placeholder="Поиск в дереве"
        >
        <button
          v-if="query"
          type="button"
          class="tree-icon-button clear-search"
          aria-label="Очистить поиск"
          data-kit-tooltip="Очистить поиск"
          @click="clearSearch"
        >
          <Icon icon="mdi:close" />
        </button>
      </div>
      <button
        v-if="!readonly"
        type="button"
        class="tree-icon-button"
        :class="{ 'is-active': editor === 'create' }"
        :aria-expanded="editor === 'create'"
        aria-label="Создать папку в текущей папке"
        data-kit-tooltip="Создать папку"
        @click="openEditor('create')"
      >
        <Icon icon="mdi:folder-plus-outline" />
      </button>
      <button
        v-if="selectedFolder && !readonly"
        type="button"
        class="tree-icon-button"
        :class="{ 'is-active': editor === 'settings' }"
        :aria-expanded="editor === 'settings'"
        aria-label="Настроить текущую папку"
        data-kit-tooltip="Настройки папки"
        @click="openEditor('settings')"
      >
        <Icon icon="mdi:folder-cog-outline" />
      </button>
    </div>

    <div v-if="editor && !readonly" class="tree-editor" @keydown.esc.stop="editor = null">
      <div class="editor-heading">
        <span>{{ editor === 'create' ? 'Новая папка' : 'Настройки папки' }}</span>
        <button
          type="button"
          class="tree-icon-button"
          aria-label="Отменить"
          data-kit-tooltip="Отменить"
          @click="editor = null"
        >
          <Icon icon="mdi:close" />
        </button>
      </div>
      <form v-if="editor === 'create'" @submit.prevent="create">
        <input
          ref="editorInput"
          v-model="newName"
          aria-label="Название новой папки"
          placeholder="Название папки"
          required
          maxlength="200"
        >
        <button type="submit" class="editor-submit" :disabled="!newName.trim()">
          Создать
        </button>
      </form>
      <form v-else-if="selectedFolder" @submit.prevent="save">
        <label>Название<input
          ref="editorInput"
          v-model="editName"
          required
          maxlength="200"
        ></label>
        <label>Родительская папка
          <select v-model="parentId">
            <option value="">Все документы</option>
            <option v-for="folder in destinations" :key="folder.id" :value="folder.id">{{ folder.path }}</option>
          </select>
        </label>
        <div class="editor-actions">
          <button
            type="button"
            class="tree-icon-button tree-delete"
            aria-label="Удалить папку"
            data-kit-tooltip="Удалить папку"
            @click="emit('deleteFolder', selectedFolder.id)"
          >
            <Icon icon="mdi:trash-can-outline" />
          </button>
          <button type="submit" class="editor-submit" :disabled="!settingsChanged">
            Сохранить
          </button>
        </div>
      </form>
    </div>

    <div class="tree-scroll">
      <button
        type="button"
        class="tree-root"
        :aria-current="currentFolderId === null && !selectedDocumentId ? 'location' : undefined"
        @click="selectFolder(null)"
      >
        <Icon icon="mdi:folder-home-outline" class="entry-icon" />
        <span class="entry-name">Все документы</span>
        <span class="root-count" :aria-label="`Всего файлов: ${documents.length}`">{{ documents.length }}</span>
      </button>
      <ul class="tree-list">
        <li
          v-for="row in rows"
          :key="row.key"
          :style="{ '--tree-depth': Math.min(row.depth, 6) }"
          class="tree-row"
          :class="{ 'is-selected': row.folder ? currentFolderId === row.folder.id && !selectedDocumentId : selectedDocumentId === row.document?.id }"
        >
          <span v-if="row.depth" class="indent-guides" aria-hidden="true" />
          <template v-if="row.folder">
            <button
              v-if="row.hasChildren"
              type="button"
              class="tree-expand"
              :aria-expanded="isExpanded(row.folder.id)"
              :aria-label="`${isExpanded(row.folder.id) ? 'Свернуть' : 'Раскрыть'} папку ${row.folder.name}`"
              :disabled="!!needle"
              @click="toggle(row.folder.id)"
            >
              <Icon :icon="isExpanded(row.folder.id) ? 'mdi:chevron-down' : 'mdi:chevron-right'" />
            </button>
            <span v-else class="tree-expand-spacer" aria-hidden="true" />
            <button
              type="button"
              class="tree-entry folder-entry"
              :aria-current="currentFolderId === row.folder.id && !selectedDocumentId ? 'location' : undefined"
              :aria-label="row.folder.name"
              data-kit-tooltip
              @click="selectFolder(row.folder.id)"
            >
              <Icon :icon="isExpanded(row.folder.id) && row.hasChildren ? 'mdi:folder-open-outline' : 'mdi:folder-outline'" class="entry-icon folder-icon" :style="row.folder.color ? { color: row.folder.color } : undefined" />
              <span class="entry-name">{{ row.folder.name }}</span>
            </button>
          </template>
          <template v-else-if="row.document">
            <span class="tree-expand-spacer" aria-hidden="true" />
            <button
              type="button"
              class="tree-entry tree-file"
              :aria-current="selectedDocumentId === row.document.id ? 'true' : undefined"
              :aria-label="row.document.title || row.document.originalName"
              data-kit-tooltip
              @click="emit('selectDocument', row.document)"
            >
              <Icon :icon="fileIcon(row.document)" class="entry-icon" /><span class="entry-name">{{ row.document.title || row.document.originalName }}</span>
            </button>
          </template>
        </li>
      </ul>
      <p v-if="!rows.length" class="tree-hint">
        {{ needle ? 'Ничего не найдено' : 'Пока нет папок и файлов' }}
      </p>
    </div>
  </nav>
</template>

<style scoped lang="scss">
.documents-tree {
  --tree-row-height: 28px;
  --tree-indent: 10px;
  --tree-toggle-width: 20px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  min-height: 0;
  font-size: 0.8125rem;
}
button,
input,
select {
  font: inherit;
  box-sizing: border-box;
}
button {
  display: flex;
  align-items: center;
  gap: 6px;
  border: 0;
  border-radius: var(--r-s);
  background: transparent;
  color: var(--fg-primary-color);
  cursor: pointer;
  text-align: left;
  &:focus-visible {
    outline: 2px solid var(--fg-accent-color);
    outline-offset: -2px;
  }
  &:disabled {
    cursor: default;
  }
}
.tree-tools {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 3px;
}
.tree-icon-button {
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  padding: 0;
  justify-content: center;
  color: var(--fg-secondary-color);
  font-size: 16px;
  &:hover,
  &.is-active {
    background: var(--bg-hover-color);
    color: var(--fg-accent-color);
  }
}
.tree-search {
  display: flex;
  align-items: center;
  min-width: 0;
  flex: 1;
  gap: 5px;
  height: 30px;
  padding: 0 6px;
  background: var(--bg-primary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-s);
  box-sizing: border-box;
  &:focus-within {
    border-color: var(--fg-accent-color);
  }
  .search-icon {
    flex: none;
    color: var(--fg-tertiary-color);
    font-size: 15px;
  }
  input {
    width: 100%;
    min-width: 0;
    padding: 0;
    color: var(--fg-primary-color);
    border: 0;
    outline: 0;
    background: transparent;
    &::placeholder {
      color: var(--fg-tertiary-color);
    }
    &::-webkit-search-cancel-button {
      display: none;
    }
  }
  .clear-search {
    width: 20px;
    height: 24px;
    font-size: 14px;
  }
}
.tree-scroll {
  min-height: 0;
  min-width: 0;
  overflow: hidden auto;
  overscroll-behavior: contain;
}
.tree-root,
.tree-row {
  min-width: 0;
  border-radius: var(--r-s);
  min-height: var(--tree-row-height);
  &:hover {
    background: var(--bg-hover-color);
  }
  &.is-selected,
  &[aria-current] {
    background: color-mix(in srgb, var(--fg-accent-color) 12%, transparent);
    color: var(--fg-accent-color);
  }
}
.tree-root {
  width: 100%;
  gap: 6px;
  padding: 0 7px;
  font-weight: 500;
  margin-bottom: 3px;
}
.root-count {
  flex-shrink: 0;
  margin-left: auto;
  font-size: 0.6875rem;
  color: var(--fg-tertiary-color);
  font-variant-numeric: tabular-nums;
}
.tree-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.tree-row {
  display: flex;
  align-items: center;
  position: relative;
  padding-inline-start: calc(var(--tree-depth) * var(--tree-indent));
}
.indent-guides {
  position: absolute;
  inset-block: 0;
  inset-inline-start: 0;
  width: calc(var(--tree-depth) * var(--tree-indent));
  pointer-events: none;
  background: repeating-linear-gradient(
    to right,
    transparent 0,
    transparent calc(var(--tree-indent) - 1px),
    var(--border-secondary-color) calc(var(--tree-indent) - 1px),
    var(--border-secondary-color) var(--tree-indent)
  );
  opacity: 0.7;
}
.tree-expand,
.tree-expand-spacer {
  flex: 0 0 var(--tree-toggle-width);
  height: var(--tree-row-height);
  padding: 0;
}
.tree-expand {
  justify-content: center;
  font-size: 14px;
  color: var(--fg-tertiary-color);
  &:hover:not(:disabled) {
    background: var(--bg-tertiary-color);
    color: var(--fg-primary-color);
  }
}
.tree-entry {
  flex: 1 1 0;
  min-width: 0;
  align-self: stretch;
  padding: 0 5px 0 0;
  gap: 5px;
  color: inherit;
  &[aria-current] {
    color: var(--fg-accent-color);
    font-weight: 600;
  }
}
.entry-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.entry-icon {
  font-size: 16px;
  color: var(--fg-tertiary-color);
  flex-shrink: 0;
}
.folder-icon {
  color: var(--fg-secondary-color);
}
.is-selected .entry-icon,
.tree-root[aria-current] .entry-icon {
  color: var(--fg-accent-color);
}
.tree-hint {
  margin: 8px 7px;
  font-size: 0.75rem;
  color: var(--fg-tertiary-color);
}
.tree-editor {
  flex: 0 0 auto;
  padding: 6px;
  background: var(--bg-primary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-s);
  display: flex;
  flex-direction: column;
  gap: 6px;
  .editor-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-weight: 600;
    font-size: 0.75rem;
    .tree-icon-button {
      height: 24px;
      width: 24px;
    }
  }
  form,
  label {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  label {
    color: var(--fg-secondary-color);
    font-size: 0.75rem;
    gap: 3px;
  }
  input,
  select {
    width: 100%;
    min-width: 0;
    height: 30px;
    border: 1px solid var(--border-secondary-color);
    border-radius: var(--r-s);
    color: var(--fg-primary-color);
    background: var(--bg-primary-color);
    padding: 0 6px;
    &:focus-visible {
      outline: 1px solid var(--fg-accent-color);
    }
  }
}
.editor-actions {
  display: flex;
  gap: 6px;
  .editor-submit {
    flex: 1;
  }
}
.editor-submit {
  min-height: 28px;
  justify-content: center;
  color: var(--fg-inverted-color);
  background: var(--fg-accent-color);
  &:disabled {
    opacity: 0.5;
  }
}
.tree-delete {
  color: var(--fg-error-color);
  &:hover {
    color: var(--fg-error-color);
    background: color-mix(in srgb, var(--fg-error-color) 10%, transparent);
  }
}
.is-compact {
  --tree-row-height: 36px;
  --tree-indent: 12px;
  --tree-toggle-width: 30px;
  gap: 6px;
  font-size: 0.875rem;
  .tree-search {
    height: 38px;
    input {
      font-size: 16px;
    }
  }
  .tree-icon-button {
    width: 36px;
    height: 36px;
  }
  .clear-search {
    width: 26px;
    height: 30px;
  }
  .tree-entry {
    gap: 6px;
  }
  .tree-root {
    padding-inline: 8px;
  }
  .entry-icon {
    font-size: 16px;
  }
  .tree-editor {
    padding: 8px;
    input,
    select {
      height: 40px;
      font-size: 16px;
    }
  }
  .editor-submit {
    min-height: 40px;
  }
}
@media (pointer: coarse) {
  .is-compact {
    .tree-icon-button {
      width: 44px;
      height: 44px;
    }
    .tree-search {
      height: 44px;
    }
  }
}
</style>
