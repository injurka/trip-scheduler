<script setup lang="ts">
import type { Node as ProseMirrorNode } from '@milkdown/kit/prose/model'
import type { NodeView } from '@milkdown/kit/prose/view'
import type { NoteFrontmatter } from '../../lib/note-frontmatter'
import type { TripNote } from '~/shared/services/api/model/types'
import { computed, inject, nextTick, provide, ref, watch } from 'vue'
import { KitInlineMdEditorWrapper } from '~/components/01.kit/kit-inline-md-editor'
import { noteLinkResolverKey } from '~/components/01.kit/kit-markdown-viewer'
import { createDataviewJsNodeView } from '../../lib/dataviewjs-renderer'
import { composeNoteContent, readNoteFrontmatter } from '../../lib/note-frontmatter'
import NoteProperties from './note-properties.vue'

interface Props {
  noteId: string
  content: string | null
  readonly: boolean
  dataviewNotes: TripNote[]
  dataviewRefreshKey: number
}

const props = defineProps<Props>()
const emit = defineEmits<{
  'update:content': [noteId: string, value: string]
  'uploadImage': [file: File]
  'selectNote': [id: string]
  'toggleTask': [payload: { noteId: string, lineIndex: number }]
}>()

const resolveDay = inject(noteLinkResolverKey, undefined)
const frontmatter = ref<NoteFrontmatter>({ raw: '', body: '', properties: [] })
const localContent = ref('')
const containerRef = ref<HTMLElement | null>(null)

const noteIds = computed(() => {
  const ids = new Map<string, string | undefined>()

  for (const note of props.dataviewNotes) {
    if (note.type === 'folder')
      continue

    const title = note.title.replace(/\.md$/i, '')
    ids.set(title, ids.has(title) ? undefined : note.id)
  }

  return ids
})

// Обновляем локальный контент ТОЛЬКО при смене самой заметки.
// Если сервер возвращает ответ, пока мы печатаем - мы его игнорируем
watch(() => props.noteId, () => {
  applyContent(props.content)
  nextTick(() => {
    if (containerRef.value) {
      containerRef.value.scrollTop = 0
    }
  })
}, { immediate: true })
// Если мы в ReadOnly - разрешаем обновление извне
watch(() => props.content, (newVal) => {
  if (!props.readonly)
    return

  if (newVal !== composeNoteContent(frontmatter.value.raw, localContent.value)) {
    applyContent(newVal)
  }
})

/**
 * Свойства заметки (Obsidian frontmatter) вырезаются из содержимого редактора и
 * показываются отдельным блоком: Milkdown YAML-блок не разбирает и рисует его
 * сырым текстом. Сам блок держим байт-в-байт и дописываем обратно при записи,
 * иначе сохранение из редактора потеряло бы свойства.
 */
function applyContent(content: string | null): void {
  frontmatter.value = readNoteFrontmatter(content)
  localContent.value = frontmatter.value.body
}
function handleUpdate(val: string) {
  localContent.value = val
  emit('update:content', props.noteId, composeNoteContent(frontmatter.value.raw, val))
}
function createCodeBlockNodeView(node: ProseMirrorNode): NodeView | undefined {
  if (String(node.attrs.language ?? '').toLowerCase() !== 'dataviewjs')
    return undefined

  return createDataviewJsNodeView(node, {
    getNotes: () => props.dataviewNotes,
    currentNoteId: props.noteId,
    readonly: () => props.readonly,
    selectNote: id => emit('selectNote', id),
    toggleTask: payload => emit('toggleTask', payload),
  })
}
function handlePaste(event: ClipboardEvent) {
  if (props.readonly)
    return

  const items = event.clipboardData?.items

  if (!items)
    return

  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile()

      if (file) {
        event.preventDefault()
        emit('uploadImage', file)
      }
    }
  }
}

provide(noteLinkResolverKey, (title) => {
  const id = noteIds.value.get(title)

  if (id)
    return { href: `#note-${id}`, navigate: () => emit('selectNote', id) }

  return resolveDay?.(title)
})
</script>

<template>
  <div ref="containerRef" class="md-editor-container" @paste="handlePaste">
    <NoteProperties v-if="frontmatter.properties.length" :properties="frontmatter.properties" />

    <KitInlineMdEditorWrapper
      :key="Number(readonly)"
      :model-value="localContent"
      :readonly="readonly"
      :code-block-node-view="createCodeBlockNodeView"
      :code-block-refresh-key="dataviewRefreshKey"
      placeholder="Начните писать заметку..."
      @update:model-value="handleUpdate"
    />
  </div>
</template>

<style scoped lang="scss">
.md-editor-container {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  min-height: 100%;
  height: auto;
  padding: 24px;
  box-sizing: border-box;
  overflow-x: hidden;
  scrollbar-width: none;
  -ms-overflow-style: none;

  &::-webkit-scrollbar {
    display: none;
  }
}
</style>
