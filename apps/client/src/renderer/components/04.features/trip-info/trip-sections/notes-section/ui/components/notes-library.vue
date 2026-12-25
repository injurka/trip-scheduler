<script setup lang="ts">
import type { NoteTreeNode } from '../../composables/use-notes-section'
import type { NoteType, TripNote } from '~/shared/services/api/model/types'
import { Icon } from '@iconify/vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import NoteBreadcrumbs from './note-breadcrumbs.vue'

interface Props {
  folders: TripNote[]
  items: NoteTreeNode[]
}

defineProps<Props>()
const emit = defineEmits<{ browse: [id: string | null], select: [id: string], search: [] }>()
const icons: Record<NoteType, string> = {
  folder: 'mdi:folder-outline',
  markdown: 'mdi:file-document-outline',
  excalidraw: 'mdi:draw-pen',
}
const itemCount = new Intl.PluralRules('ru')

function describeItem(item: NoteTreeNode) {
  if (item.type === 'folder') {
    const count = item.children.length
    const form = itemCount.select(count)

    return count ? `${count} ${form === 'one' ? 'элемент' : form === 'few' ? 'элемента' : 'элементов'}` : 'Пустая папка'
  }

  return item.type === 'markdown' ? 'Заметка' : 'Скетч'
}

function openItem(item: NoteTreeNode) {
  if (item.type === 'folder')
    emit('browse', item.id)
  else
    emit('select', item.id)
}
</script>

<template>
  <div class="notes-library">
    <header class="library-header">
      <NoteBreadcrumbs v-if="folders.length" :folders="folders.slice(0, -1)" @browse="emit('browse', $event)" />
      <h1>{{ folders.at(-1)?.title ?? 'Заметки путешествия' }}</h1>
      <div class="library-toolbar">
        <div class="library-controls">
          <slot name="sidebar" />
          <KitBtn
            icon="mdi:magnify"
            variant="outlined"
            color="secondary"
            class="library-search"
            aria-label="Поиск по заметкам"
            @click="emit('search')"
          >
            <span>Поиск по заметкам</span>
            <kbd>Ctrl / ⌘ + P</kbd>
          </KitBtn>
        </div>
        <slot name="actions" />
      </div>
    </header>

    <ul v-if="items.length" class="library-items">
      <li v-for="item in items" :key="item.id">
        <KitBtn
          class="library-item"
          :class="item.type"
          variant="outlined"
          color="secondary"
          @click="openItem(item)"
        >
          <span class="item-icon">
            <Icon :icon="icons[item.type]" aria-hidden="true" />
          </span>
          <span class="item-details">
            <span class="item-title">{{ item.title }}</span>
            <span class="item-description">{{ describeItem(item) }}</span>
          </span>
          <Icon icon="mdi:chevron-right" class="item-chevron" aria-hidden="true" />
        </KitBtn>
      </li>
    </ul>
    <p v-else class="library-empty">
      {{ folders.length ? 'В этой папке пока ничего нет' : 'В путешествии пока нет заметок' }}
    </p>
  </div>
</template>

<style scoped lang="scss">
.notes-library {
  width: min(100%, 1160px);
  padding: clamp(24px, 5vw, 72px) clamp(16px, 4vw, 48px) 32px;
  margin-inline: auto;
}

.library-header {
  margin-bottom: 24px;

  h1 {
    margin: 0 0 20px;
    font: 650 clamp(1.8rem, 3.2vw, 2.85rem) / 1.12 var(--font-accent);
    letter-spacing: -0.035em;
    overflow-wrap: anywhere;
  }

  .note-breadcrumbs {
    margin-bottom: 8px;
  }
}

.library-toolbar,
.library-controls {
  display: flex;
  align-items: center;
  gap: 8px;
}

.library-toolbar {
  justify-content: space-between;
  flex-wrap: wrap;
}

.library-controls {
  flex: 1 1 280px;
  min-width: 0;
  max-width: 436px;
}

.library-search.kit-btn {
  min-width: 0;
  flex: 1;
  justify-content: flex-start;
  padding-inline: 12px;
  background: var(--bg-secondary-color);
  border-color: var(--border-secondary-color);
  border-radius: var(--r-m);
  text-align: left;
  color: var(--fg-secondary-color);
  box-shadow: none;

  :deep(.kit-btn-content) {
    width: 100%;
  }

  kbd {
    margin-left: auto;
    padding: 3px 6px;
    border: 1px solid var(--border-secondary-color);
    border-radius: var(--r-xs);
    font: 0.7rem var(--font-base);
    white-space: nowrap;
  }
}

.library-items {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 234px), 1fr));
  gap: 12px;
  list-style: none;
  margin: 0;
  padding: 0;

  li {
    display: flex;
    min-width: 0;
  }
}

.library-item.kit-btn {
  width: 100%;
  min-height: 82px;
  height: auto;
  padding: 12px;
  text-align: left;
  color: var(--fg-primary-color);
  background: var(--bg-secondary-color);
  border-color: var(--border-secondary-color);
  border-radius: var(--r-m);
  box-shadow: none;

  :deep(.kit-btn-content) {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 10px;
    width: 100%;
  }
}

.library-item.kit-btn:hover,
.library-search.kit-btn:hover {
  border-color: var(--border-accent-color);
  background: var(--bg-tertiary-color);
}

.library-item.kit-btn:focus-visible,
.library-search.kit-btn:focus-visible {
  outline: 2px solid var(--fg-accent-color);
  outline-offset: 2px;
}

.item-icon {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  font-size: 1.2rem;
  border-radius: var(--r-s);
  background: var(--bg-tertiary-color);
  color: var(--fg-secondary-color);

  .folder & {
    background: var(--bg-accent-overlay-color);
    color: var(--fg-accent-color);
  }
}

.item-details {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.item-title {
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.item-description,
.item-chevron,
.library-empty {
  color: var(--fg-secondary-color);
}

.item-description {
  font-size: 0.75rem;
  font-weight: 400;
}

.library-empty {
  padding: 20px 0;
}

@media (max-width: 600px) {
  .notes-library {
    padding-top: 20px;
  }

  .library-search.kit-btn {
    kbd {
      display: none;
    }
  }

  .library-item.kit-btn {
    min-height: 66px;
  }
}
</style>
