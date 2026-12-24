<script setup lang="ts">
import type { MarkdownLibrary } from '@injurka/trip-contract/markdown'
import type { DayMetaInfo } from '~/shared/types/models/activity'
import type { Trip } from '~/shared/types/models/trip'
import { markdownLimits } from '@injurka/trip-contract/markdown-limits'
import { v4 as uuid } from 'uuid'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
import { KitMarkdownViewer } from '~/components/01.kit/kit-markdown-viewer'
import { KitViewSwitcher } from '~/components/01.kit/kit-view-switcher'
import { useModuleStore } from '~/components/04.features/trip-info/composables/use-trip-info-module'
import { defaultLibrary, newAppearance, resolveAppearance } from '../lib/markdown-library'
import MarkdownStyleRules from './markdown-style-rules.vue'
import MarkdownStyleSettings from './markdown-style-settings.vue'

interface Props {
  library: MarkdownLibrary
  item?: DayMetaInfo
}

const props = defineProps<Props>()
const emit = defineEmits<{ close: [], apply: [id: string] }>()

const { plan } = useModuleStore(['plan'])
const confirm = useConfirm()

const visible = ref(true)
const draft = ref(cloneLibrary(props.library))
const selected = ref((props.item && resolveAppearance(props.item, draft.value)?.id) || draft.value.styles[0]?.id || '')
const sourceTrips = shallowRef<Pick<Trip, 'id' | 'title' | 'markdownLibrary'>[]>()
const source = ref('')
const loading = ref(false)
const saving = ref(false)
const narrow = ref(false)
const example = '- **Встреча:** у вокзала в 09:00.\n- **Билеты:** `650 ₽` за двоих.\n- **Итого за день:** 1 650 ₽.'
const section = ref('styles')
const sections = [
  { id: 'styles', label: 'Стили' },
  { id: 'rules', label: 'Правила' },
  { id: 'copy', label: 'Копирование' },
]

const activeIndex = computed(() => draft.value.styles.findIndex(style => style.id === selected.value))
const active = computed(() => draft.value.styles[activeIndex.value])
const matches = computed(() => plan.days.flatMap(day => day.meta ?? []).filter(item => selected.value && resolveAppearance(item, draft.value)?.id === selected.value))
const sample = computed(() => props.item || matches.value.find(item => item.content))
const previewText = computed(() => sample.value?.content || example)
const error = computed(() => {
  const names = draft.value.styles.map(s => s.name.trim().toLowerCase())

  if (names.includes('') || new Set(names).size !== names.length)
    return 'У каждого стиля должно быть уникальное название.'

  if (draft.value.rules.some(rule => !rule.match.trim()))
    return 'Заполните или удалите пустые условия.'

  return ''
})

function cloneLibrary(library: MarkdownLibrary): MarkdownLibrary {
  return {
    version: 1,
    styles: library.styles.map(style => ({ ...style })),
    rules: library.rules.map(rule => ({ ...rule })),
  }
}
function create(copy = false) {
  const id = uuid()
  const base = copy && active.value ? `${active.value.name.slice(0, 52)} · копия` : 'Новый стиль'
  let name = base

  for (let n = 2; draft.value.styles.some(s => s.name === name); n++)
    name = `${base} ${n}`

  draft.value.styles.push(copy && active.value ? { ...active.value, id, name } : newAppearance(id, name))
  selected.value = id
}
async function remove() {
  if (!active.value || !await confirm({
    title: `Удалить стиль «${active.value.name}»?`,
    description: 'Связанные правила будут удалены. Для блоков с ручным выбором останется стандартное оформление. Текст сохранится.',
  })) {
    return
  }

  draft.value.styles = draft.value.styles.filter(s => s.id !== selected.value)
  draft.value.rules = draft.value.rules.filter(rule => rule.styleId !== selected.value)
  selected.value = draft.value.styles[0]?.id ?? ''
}
async function loadSources() {
  loading.value = true

  try {
    sourceTrips.value = await plan.loadMarkdownSources()
  }
  finally {
    loading.value = false
  }
}
async function replaceLibrary() {
  const library = sourceTrips.value?.find(t => t.id === source.value)?.markdownLibrary

  if (!await confirm({
    title: 'Заменить стили и правила поездки?',
    description: 'У блоков с отсутствующими стилями будет стандартное оформление. Изменения вступят в силу после сохранения.',
  })) {
    return
  }

  draft.value = library ? cloneLibrary(library) : defaultLibrary()
  selected.value = draft.value.styles[0]?.id ?? ''
  section.value = 'styles'
}
async function save(apply = false) {
  saving.value = true

  try {
    if (!await plan.saveMarkdownLibrary(cloneLibrary(draft.value))) {
      useToast().error('Не удалось сохранить стили. Проверьте подключение и версию сервера.')

      return
    }

    if (apply && active.value)
      emit('apply', active.value.id)

    emit('close')
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <KitDialogWithClose
    v-model:visible="visible"
    title="Оформление Markdown"
    icon="mdi:palette-outline"
    :max-width="1020"
    fullscreenable
    persistent
    @update:visible="!$event && emit('close')"
  >
    <fieldset class="library" :disabled="saving">
      <KitViewSwitcher v-model="section" :items="sections" full-width />
      <template v-if="section === 'styles'">
        <div class="toolbar style-actions">
          <select v-model="selected" aria-label="Стиль">
            <option v-for="style in draft.styles" :key="style.id" :value="style.id">
              {{ style.name }}
            </option>
          </select>
          <KitBtn
            size="sm"
            icon="mdi:plus"
            :disabled="draft.styles.length >= markdownLimits.styles"
            @click="create()"
          >
            Создать
          </KitBtn>
          <KitBtn
            v-if="active"
            size="sm"
            variant="outlined"
            :disabled="draft.styles.length >= markdownLimits.styles"
            @click="create(true)"
          >
            Дублировать
          </KitBtn>
          <KitBtn
            v-if="active"
            size="sm"
            variant="text"
            @click="remove"
          >
            Удалить
          </KitBtn>
        </div>
        <div v-if="active" class="columns">
          <MarkdownStyleSettings v-model="draft.styles[activeIndex]" />
          <div class="preview">
            <div class="toolbar">
              <strong>Предпросмотр</strong>
              <label class="width-toggle"><input v-model="narrow" type="checkbox"> Узкий экран</label>
            </div>
            <p>{{ sample?.title || 'Пример' }} · Блоков с этим стилем — {{ matches.length }}</p>
            <div class="sample" :class="{ narrow }">
              <KitMarkdownViewer :appearance="active" :accent-color="sample?.color || '#f99b32'" :markdown="previewText" />
            </div>
          </div>
        </div>
        <p v-else>
          Создайте первый стиль или скопируйте набор из другой поездки.
        </p>
      </template>
      <MarkdownStyleRules
        v-else-if="section === 'rules'"
        v-model="draft.rules"
        :styles="draft.styles"
        :selected="selected"
      />
      <section v-else>
        <strong>Копирование и сброс стилей</strong>
        <p>Набор заменит стили и правила этой поездки после сохранения. Копия редактируется независимо.</p>
        <div class="toolbar">
          <KitBtn
            v-if="!sourceTrips"
            variant="text"
            size="sm"
            :disabled="loading"
            @click="loadSources"
          >
            Найти стили в моих поездках
          </KitBtn>
          <select v-model="source" aria-label="Источник стилей">
            <option value="">
              Начальный набор
            </option>
            <option v-for="trip in sourceTrips" :key="trip.id" :value="trip.id">
              {{ trip.title }}
            </option>
          </select>
          <KitBtn size="sm" variant="outlined" @click="replaceLibrary">
            Заменить набор
          </KitBtn>
        </div>
        <p v-if="sourceTrips && !sourceTrips.length">
          В других поездках нет сохранённых стилей.
        </p>
      </section>
      <p v-if="error" role="alert">
        {{ error }}
      </p>
      <div class="toolbar actions">
        <KitBtn variant="text" @click="emit('close')">
          Отмена
        </KitBtn>
        <KitBtn :disabled="!!error || saving" :variant="item ? 'outlined' : 'solid'" @click="save()">
          Сохранить для поездки
        </KitBtn>
        <KitBtn v-if="item && active && section === 'styles'" :disabled="!!error || saving" @click="save(true)">
          Сохранить и выбрать
        </KitBtn>
      </div>
    </fieldset>
  </KitDialogWithClose>
</template>

<style scoped lang="scss">
.library {
  display: grid;
  min-width: 0;
  gap: 14px;
  padding: 0;
  border: 0;
  margin: 0;
  font-size: 0.9rem;
}
.columns {
  display: grid;
  grid-template-columns: minmax(320px, 2fr) minmax(0, 3fr);
  gap: 24px;
}
.toolbar,
label {
  display: flex;
  align-items: center;
  gap: 8px;
}
.toolbar {
  flex-wrap: wrap;
}
.library :deep(select),
.library :deep(input:not([type])) {
  min-width: 0;
  max-width: 100%;
  padding: 9px;
  font: inherit;
  color: var(--fg-primary-color);
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-s);
}
option {
  background: var(--bg-primary-color);
  color: var(--fg-primary-color);
}
input {
  accent-color: var(--fg-accent-color);
}
.toolbar > :is(select, input) {
  flex: 1 1 140px;
}
.preview {
  align-self: start;
  min-width: 0;
  padding: 16px;
  background: var(--bg-secondary-color);
  border-radius: var(--r-m);
}
.preview .toolbar {
  justify-content: space-between;
}
.sample {
  overflow: auto;
  max-height: 48vh;
  margin: auto;
}
.narrow {
  max-width: 330px;
}
.actions {
  border-top: 1px solid var(--border-secondary-color);
  padding-top: 14px;
}
section .toolbar {
  margin: 12px 0;
}
.actions {
  justify-content: flex-end;
}
p {
  color: var(--fg-secondary-color);
  margin: 10px 0;
}
[role='alert'] {
  color: var(--fg-accent-color);
}
@media (max-width: 760px) {
  .columns {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }

  .width-toggle {
    display: none;
  }
  .style-actions > select {
    flex-basis: 100%;
  }
  .style-actions {
    justify-content: space-between;
    gap: 4px;
  }
  .preview {
    grid-row: 1;
    padding: 12px;
  }
  .preview p {
    font-size: 0.8rem;
  }
  .sample {
    max-height: 23vh;
  }
}
</style>
