<script setup lang="ts">
import type { CalendarDate } from '@internationalized/date'
import type { ImportProgress, Preview } from './obsidian.worker'
import { Icon } from '@iconify/vue'
import { useEventListener, useFileDialog, useStorage } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
import { KitDisclosure } from '~/components/01.kit/kit-disclosure'
import { KitInput } from '~/components/01.kit/kit-input'
import { KitSwitch } from '~/components/01.kit/kit-switch'
import { CalendarPopover } from '~/components/02.shared/calendar-popover'
import { AppRoutePaths } from '~/shared/constants/routes'
import { SERVER_URL } from '~/shared/lib/env'
import { telemetryHeaders } from '~/shared/services/telemetry/identity'
import { refreshTokensIfNeeded } from '~/shared/services/trpc/auth-token.service'
import { trpc } from '~/shared/services/trpc/trpc.service'
import { useAuthStore } from '~/shared/store/auth.store'
import ObsidianImportGuide from './obsidian-import-guide.vue'
import ObsidianProgress from './obsidian-progress.vue'
import { clearRecovery, locked, recoveryDB, recoveryKey } from './obsidian-recovery'
import ObsidianThumbnail from './obsidian-thumbnail.vue'

const emit = defineEmits<{ created: [id: string], deleted: [] }>()
const visible = defineModel<boolean>('visible', { required: true })

const auth = useAuthStore()
const { open, onChange } = useFileDialog({ directory: true, multiple: true, reset: true })
const unfinished = useStorage<string[]>(
  `obsidian-incomplete:${auth.user?.id}`,
  [],
  undefined,
  { flush: 'sync' },
)

const saved = shallowRef<{ id: string, title: string }>()
const deleting = ref(false)
const confirmDelete = ref('')
const key = recoveryKey(SERVER_URL, auth.user?.id ?? '')
const files = shallowRef<File[]>([])
const preview = shallowRef<Preview>()
const progress = shallowRef<ImportProgress>()
const error = ref('')
const confirmCancel = ref(false)
const stopping = ref(false)
const closeAfterCancel = ref(false)
const pendingTrip = ref('')
const startDate = shallowRef<CalendarDate | null>(null)
const useLlm = ref(false)
const geocode = ref(false)
const remember = ref(false)
const documents = ref(true)
const notes = ref(true)
const images = ref(true)
const title = ref('')
const shareSlug = ref('')
const restored = ref(false)
let worker: Worker | undefined
const options = [
  { id: 'geo', label: 'Поиск мест и станций метро', hint: 'Сервер получит названия мест и координаты.', enabled: geocode },
  { id: 'ai', label: 'Разбор маршрута с ИИ', hint: 'Сервер отправит текст дней провайдеру ИИ. Расходуются кредиты.', enabled: useLlm },
  { id: 'draft', label: 'Сохранять черновик в браузере', hint: 'Чтобы продолжить позже, выберите ту же папку с теми же настройками.', enabled: remember },
]
const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const statusLabels = { draft: 'Черновик', planned: 'Запланировано', completed: 'Завершено' }

const uploading = computed(() => !!preview.value && !!progress.value)
const rollingBack = computed(() => progress.value?.stage === 'rollback')
const slugError = computed(() => {
  const slug = shareSlug.value.trim()

  if (!slug)
    return null

  if (slug.length < 3 || slug.length > 80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
    return 'От 3 до 80 символов. Используйте строчные латинские буквы, цифры и дефисы между словами.'

  if (/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(slug))
    return 'Слаг не может быть UUID.'

  return null
})
const folderName = computed(() => files.value[0]?.webkitRelativePath.split('/')[0])
const plan = computed(() => preview.value?.plan)
const noteFiles = computed(() => {
  const section = plan.value?.notes

  if (!section)
    return []

  return [
    ...section.rootNotes.map(note => ({ ...note, folder: '' })),
    ...section.folders.flatMap(folder => folder.files.map(note => ({ ...note, folder: folder.folderName }))),
  ]
})
const pictures = computed(() => {
  const local = new Map(files.value.map(file => [`/vault/${file.webkitRelativePath}`, file]))

  return (preview.value?.imagePaths ?? []).map(path => ({ path, file: local.get(path) }))
})
const groups = computed(() => [
  { key: 'images', label: 'Изображения', count: pictures.value.length, enabled: images },
  { key: 'notes', label: 'Заметки', count: noteFiles.value.length, enabled: notes },
  { key: 'documents', label: 'Документы', count: plan.value?.documents.length ?? 0, enabled: documents },
].filter(group => group.count))

watch(unfinished, readSaved, { immediate: true })

async function readSaved() {
  const db = await recoveryDB()
  saved.value = await db.get('trips', key)
}
async function removeTrip(id: string) {
  deleting.value = true
  error.value = ''

  try {
    await locked(key, async () => {
      if (!unfinished.value.includes(id))
        throw new Error('Импорт уже завершён в другой вкладке.')

      const current = await (await recoveryDB()).get('trips', key)

      if (saved.value?.id === id && current?.id !== id)
        throw new Error('Состояние импорта изменилось. Откройте окно заново.')

      await trpc.trip.delete.mutate({ tripId: id })

      if (current?.id === id)
        await clearRecovery(key)

      forget(id)
      reset()
      emit('deleted')
    })
  }
  catch (reason) {
    error.value = reason instanceof Error ? reason.message : 'Не удалось удалить поездку'
  }
  finally {
    deleting.value = false
    confirmDelete.value = ''
  }
}
function workerCredentials() {
  const token = auth.tokenPair.accessToken

  return { token, telemetry: telemetryHeaders(token, auth.user?.id) }
}
function resume(id: string) {
  startWorker()
  pendingTrip.value = id
  progress.value = { stage: 'trip', detail: 'Восстанавливаем план' }
  worker?.postMessage({ resume: id, userId: auth.user?.id, url: SERVER_URL, ...workerCredentials() })
}
function forget(id: string) {
  if (saved.value?.id === id)
    saved.value = undefined

  unfinished.value = unfinished.value.filter(item => item !== id)

  if (pendingTrip.value === id)
    pendingTrip.value = ''
}
function requestCancel(close: boolean) {
  if (stopping.value || rollingBack.value)
    return

  closeAfterCancel.value = close
  confirmCancel.value = true
}
function cancelUpload() {
  confirmCancel.value = false
  stopping.value = true
  worker?.postMessage({ cancel: true })
}
function handleCancelled() {
  progress.value = undefined
  stopping.value = false

  if (pendingTrip.value) {
    error.value = 'Не удалось подтвердить удаление черновика. Проверьте поездку перед повторным импортом.'

    return
  }

  if (closeAfterCancel.value)
    visible.value = false
}
function fileSize(bytes: number) {
  return bytes < 1048576 ? `${Math.ceil(bytes / 1024)} КБ` : `${(bytes / 1048576).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} МБ`
}
function handleVisibility(open: boolean) {
  if (!open && uploading.value)
    requestCancel(true)
  else visible.value = open
}
function displayDate(value: string) {
  const date = new Date(value)

  return Number.isNaN(date.getTime()) ? value : dateFormat.format(date)
}
function reset() {
  worker?.terminate()
  worker = undefined
  preview.value = undefined
  error.value = ''
  progress.value = undefined
}
function setProgress(next?: ImportProgress) {
  progress.value = next

  if (!next || rollingBack.value)
    confirmCancel.value = false

  if (!next)
    stopping.value = false
}
function handleLifecycle(data: { resuming?: Preview, pendingTrip?: string, removedTrip?: string, cancelled?: boolean }) {
  if (data.resuming) {
    preview.value = data.resuming
    title.value = data.resuming.plan.trip.title
    images.value = data.resuming.plan.options.uploadImages
    notes.value = data.resuming.plan.modules.notes
    documents.value = data.resuming.plan.modules.documents

    return true
  }

  if (data.pendingTrip) {
    pendingTrip.value = data.pendingTrip
    unfinished.value = [...unfinished.value, data.pendingTrip]

    return true
  }

  if (data.removedTrip) {
    forget(data.removedTrip)

    return true
  }

  if (data.cancelled) {
    handleCancelled()

    return true
  }

  return false
}
function startWorker() {
  reset()
  worker = new Worker(new URL('./obsidian.worker.ts', import.meta.url), { type: 'module' })
  worker.onerror = () => {
    setProgress()
    error.value = 'Ошибка обработки папки. Попробуйте выбрать её заново.'
  }
  worker.onmessage = async ({ data }) => {
    if (data.refresh) {
      const current = worker
      const ok = await refreshTokensIfNeeded()
      current?.postMessage({ refreshed: ok ? auth.tokenPair.accessToken || '' : '' })

      return
    }

    if (handleLifecycle(data))
      return

    setProgress(data.progress)

    if (data.error) {
      error.value = data.error
      await readSaved()
    }

    if (data.preview) {
      preview.value = data.preview
      restored.value = !!data.restored
      title.value = data.preview.plan.trip.title
      shareSlug.value = data.preview.plan.trip.shareSlug ?? ''
    }

    if (data.created) {
      forget(data.created)
      visible.value = false
      emit('created', data.created)
    }
  }
}
function prepare() {
  startWorker()
  progress.value = { stage: 'folder' }
  worker?.postMessage({
    entries: files.value.map(file => ({ path: file.webkitRelativePath, file })),
    startDate: startDate.value?.toString(),
    geocode: geocode.value,
    useLlm: useLlm.value,
    remember: remember.value,
    userId: auth.user?.id,
    url: SERVER_URL,
    ...workerCredentials(),
  })
}
function upload() {
  error.value = ''
  progress.value = { stage: 'trip' }
  worker?.postMessage({
    title: title.value.trim(),
    shareSlug: shareSlug.value.trim(),
    documents: documents.value,
    notes: notes.value,
    images: images.value,
    ...workerCredentials(),
  })
}

useEventListener('beforeunload', (event) => {
  if (!uploading.value)
    return

  event.preventDefault()
  event.returnValue = true
})
onBeforeRouteLeave(() => {
  if (!uploading.value)
    return true

  requestCancel(true)

  return false
})
onChange((selected) => {
  if (!selected)
    return

  files.value = Array.from(selected).filter(file => !file.webkitRelativePath.split('/').some(part => part.startsWith('.')))
  error.value = files.value.length ? '' : 'Не нашли файлов. Выберите папку одного путешествия.'
})

onBeforeUnmount(() => worker?.terminate())
</script>

<template>
  <KitDialogWithClose
    :visible="visible"
    title="Импорт путешествия из папки"
    icon="mdi:folder-multiple-outline"
    :max-width="560"
    :persistent="!!progress || deleting"
    @update:visible="handleVisibility"
  >
    <div class="import-flow">
      <p v-if="!auth.isAuthenticated">
        Войдите в аккаунт для импорта путешествия.
      </p>
      <ObsidianProgress
        v-else-if="progress"
        :progress="progress"
        :title="preview ? title : folderName || 'Папка путешествия'"
        :plan="plan"
        :images="images ? pictures.length : 0"
        :notes="notes ? noteFiles.length : 0"
        :documents="documents ? plan?.documents.length || 0 : 0"
      />
      <div v-else-if="unfinished.length" class="recovery">
        <strong>Незавершённый импорт</strong>
        <div v-for="id in unfinished" :key="id" class="copy">
          <RouterLink :to="AppRoutePaths.Trip.Info(id)">
            {{ saved?.id === id ? saved.title : 'Открыть поездку' }}
          </RouterLink>
          <template v-if="confirmDelete === id">
            <span>Удалить эту поездку и её вложения с сервера? Исходные файлы останутся на устройстве.</span>
            <div class="actions">
              <KitBtn
                size="sm"
                variant="text"
                :disabled="deleting"
                @click="confirmDelete = ''"
              >
                Отмена
              </KitBtn>
              <KitBtn size="sm" :disabled="deleting" @click="removeTrip(id)">
                Удалить поездку
              </KitBtn>
            </div>
          </template>
          <template v-else>
            <span v-if="saved?.id === id">План и файлы сохранены в браузере. При продолжении уже загруженные данные будут сверены с поездкой.</span>
            <span v-else>План восстановления не найден. Проверьте содержимое поездки перед удалением.</span>
            <div class="actions">
              <KitBtn
                v-if="saved?.id !== id"
                size="sm"
                variant="text"
                color="secondary"
                @click="forget(id)"
              >
                Скрыть
              </KitBtn>
              <KitBtn
                size="sm"
                variant="outlined"
                color="secondary"
                @click="confirmDelete = id"
              >
                Удалить
              </KitBtn>
              <KitBtn v-if="saved?.id === id" size="sm" @click="resume(id)">
                Продолжить импорт
              </KitBtn>
            </div>
          </template>
        </div>
      </div>
      <template v-else-if="!preview || !plan">
        <ObsidianImportGuide />
        <div class="folder">
          <Icon :icon="files.length ? 'mdi:check-circle-outline' : 'mdi:folder-open-outline'" class="folder-icon" />
          <div class="copy">
            <strong>{{ folderName || 'Папка путешествия' }}</strong>
            <span v-if="files.length">Файлов в папке — {{ files.length }}</span>
            <span v-else>Маршрут и вложения одной поездки.</span>
          </div>
          <KitBtn variant="tonal" size="sm" @click="open()">
            {{ files.length ? 'Сменить' : 'Выбрать папку' }}
          </KitBtn>
        </div>
        <div class="row">
          <strong>Дата начала</strong>
          <CalendarPopover v-model="startDate" align="end">
            <template #trigger>
              <KitBtn
                icon="mdi:calendar-month-outline"
                variant="outlined"
                color="secondary"
                size="sm"
              >
                {{ startDate ? displayDate(startDate.toString()) : 'Из маршрута' }}
              </KitBtn>
            </template>
          </CalendarPopover>
        </div>
        <div class="settings">
          <label
            v-for="option in options"
            :key="option.id"
            class="row"
            :for="`obsidian-${option.id}`"
          >
            <span class="copy"><strong>{{ option.label }}</strong><span>{{ option.hint }}</span></span>
            <KitSwitch :id="`obsidian-${option.id}`" v-model="option.enabled.value" :aria-label="option.label" />
          </label>
        </div>
        <div class="hint">
          <Icon :icon="geocode || useLlm ? 'mdi:cloud-outline' : 'mdi:lock-outline'" />
          {{ geocode || useLlm ? 'Вложения загрузятся только после подтверждения.' : 'План будет подготовлен на этом устройстве.' }}
        </div>
      </template>
      <template v-else>
        <div class="copy">
          <span>{{ restored ? 'План восстановлен' : 'План готов' }} · {{ displayDate(plan.trip.startDate) }} — {{ displayDate(plan.trip.endDate) }}</span>
          <KitInput v-model="title" label="Название путешествия" />
          <strong>{{ statusLabels[plan.trip.status] }} · {{ plan.trip.visibility === 'public' ? 'Публичное' : 'Приватное' }}</strong>
          <span v-if="plan.trip.cities.length">{{ plan.trip.cities.join(' · ') }}</span>
        </div>
        <div class="copy">
          <KitInput
            v-model="shareSlug"
            label="Слаг ссылки на путешествие"
            placeholder="singapore-malaysia"
            :error="slugError"
          />
          <span>Необязательно. Если указать слаг, путешествие смогут открыть все, у кого есть ссылка.</span>
        </div>
        <div class="stats">
          <span><b>{{ plan.days.length }}</b>Дней</span>
          <span><b>{{ plan.stats.activities }}</b>Активностей</span>
          <span><b>{{ plan.sections.bookings?.bookings.length ?? 0 }}</b>Броней</span>
          <span><b>{{ plan.stats.locations }}</b>Точек</span>
        </div>
        <p v-if="plan.options.useLlm && plan.stats.llm.fallback" class="hint">
          <Icon icon="mdi:information-outline" />
          Дней без ответа ИИ — {{ plan.stats.llm.fallback }}. Для них использован разбор Markdown.
        </p>
        <KitDisclosure
          v-if="preview.issues.length"
          icon="mdi:alert-circle-outline"
          label="Замечания проверки"
          :count="preview.issues.length"
        >
          <div v-for="(issue, i) in preview.issues" :key="i" class="item copy">
            <strong v-if="issue.file">{{ issue.file }}</strong><span>{{ issue.message }}</span>
          </div>
        </KitDisclosure>
        <KitDisclosure icon="mdi:map-outline" label="Маршрут по дням" :count="plan.days.length">
          <div class="days">
            <KitDisclosure
              v-for="day in plan.days"
              :key="day.dayNumber"
              class="day"
              :label="day.title"
              :description="displayDate(day.date)"
              :count="day.activities.length"
            >
              <div v-for="(act, i) in day.activities" :key="i" class="item activity">
                <span>{{ act.startTime }} – {{ act.endTime }}</span>{{ act.title }}
              </div>
            </KitDisclosure>
          </div>
        </KitDisclosure>
        <section v-if="groups.length" class="attachments">
          <strong>Добавить к маршруту</strong>
          <div class="groups">
            <div v-for="group in groups" :key="group.key" class="group">
              <KitSwitch
                v-model="group.enabled.value"
                size="sm"
                class="include"
                :aria-label="`Импортировать: ${group.label}`"
              />
              <KitDisclosure v-slot="{ open: expanded }" :label="group.label" :count="group.count">
                <template v-if="expanded">
                  <div v-if="group.key === 'images'" class="gallery">
                    <figure v-for="picture in pictures" :key="picture.path" :data-kit-tooltip="picture.path">
                      <ObsidianThumbnail v-if="picture.file" :file="picture.file" />
                      <figcaption>{{ picture.path.split('/').pop() }}</figcaption>
                      <span v-if="picture.file">{{ fileSize(picture.file.size) }}</span>
                    </figure>
                  </div>
                  <template v-else-if="group.key === 'notes'">
                    <div v-for="(note, i) in noteFiles" :key="i" class="item copy">
                      <span v-if="note.folder">{{ note.folder }}</span>
                      <strong>{{ note.title }}</strong>
                      <span class="excerpt">{{ note.content.replace(/^---[\s\S]*?\n---/, '').trim().slice(0, 240) }}</span>
                    </div>
                  </template>
                  <template v-else>
                    <div v-for="doc in plan.documents" :key="doc.filePath" class="item copy">
                      <span v-if="doc.folderPath.length">{{ doc.folderPath.join(' / ') }}</span>
                      <strong>{{ doc.fileName }}</strong>
                      <span>{{ fileSize(doc.sizeBytes) }} · {{ doc.access === 'private' ? 'Приватный' : 'Общий' }}</span>
                    </div>
                  </template>
                </template>
              </KitDisclosure>
            </div>
          </div>
        </section>
        <div class="hint">
          <Icon icon="mdi:lock-outline" />До завершения импорта план и выбранные файлы сохранятся в этом браузере.
        </div>
      </template>
      <p v-if="error" role="alert">
        {{ error }}
      </p>
    </div>
    <template v-if="auth.isAuthenticated && (progress || !unfinished.length)" #footer>
      <template v-if="uploading">
        <span v-if="stopping || rollingBack" role="status">{{ rollingBack ? 'Удаляем незавершённую поездку…' : 'Ждём завершения текущих запросов…' }}</span>
        <div v-else-if="confirmCancel" class="confirm">
          <strong>Остановить импорт?</strong>
          <span>Незавершённая поездка будет удалена. Исходные файлы останутся без изменений.</span>
          <div class="actions">
            <KitBtn
              size="sm"
              variant="text"
              color="secondary"
              @click="confirmCancel = false"
            >
              Продолжить
            </KitBtn>
            <KitBtn size="sm" @click="cancelUpload">
              Остановить импорт
            </KitBtn>
          </div>
        </div>
        <KitBtn
          v-else
          variant="outlined"
          color="secondary"
          @click="requestCancel(false)"
        >
          Отменить импорт
        </KitBtn>
      </template>
      <KitBtn
        v-else-if="progress"
        variant="outlined"
        color="secondary"
        @click="reset"
      >
        Отменить подготовку
      </KitBtn>
      <template v-else-if="preview">
        <KitBtn variant="text" color="secondary" @click="reset">
          Назад
        </KitBtn>
        <KitBtn :disabled="!title.trim() || !!slugError" @click="upload">
          Импортировать
        </KitBtn>
      </template>
      <template v-else>
        <KitBtn variant="text" color="secondary" @click="visible = false">
          Отмена
        </KitBtn>
        <KitBtn :disabled="!files.length" @click="prepare">
          Подготовить план
        </KitBtn>
      </template>
    </template>
  </KitDialogWithClose>
</template>

<style scoped lang="scss">
.confirm,
.recovery {
  display: grid;
  gap: 8px;
  font-size: 0.875rem;
  color: var(--fg-primary-color);
}
.confirm span,
.recovery span {
  color: var(--fg-secondary-color);
}
.recovery {
  padding: 12px;
  border-radius: var(--r-s);
  background: var(--bg-secondary-color);
}
.recovery a {
  color: var(--fg-accent-color);
}
.actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}
.import-flow,
.days {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 0.875rem;
  line-height: 1.4;
  color: var(--fg-primary-color);
}
.import-flow {
  padding: 2px;
}
strong,
b {
  font-weight: 600;
}
.folder,
.row,
.hint {
  display: flex;
  align-items: center;
  gap: 12px;
}
.folder,
.stats {
  background: var(--bg-secondary-color);
  border-radius: var(--r-m);
  padding: 16px;
}
.folder {
  flex-wrap: wrap;
}
.folder-icon {
  color: var(--fg-accent-color);
  font-size: 2rem;
}
.folder .copy {
  flex: 1 1 160px;
}
.copy {
  display: grid;
  min-width: 0;
  gap: 4px;
}
.copy > span,
.hint,
.stats span {
  color: var(--fg-secondary-color);
  font-size: 0.8125rem;
}
.row {
  justify-content: space-between;
  gap: 16px;
}
.settings {
  border-block: 1px solid var(--border-secondary-color);
}
.settings .row {
  cursor: pointer;
  padding: 10px 0;
}
.settings .row + .row {
  border-top: 1px solid var(--border-secondary-color);
}
.hint {
  gap: 6px;
}
.hint svg {
  flex: none;
  font-size: 1rem;
}
.stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  text-align: center;
  padding: 10px 4px;
}
.stats b {
  display: block;
  color: var(--fg-primary-color);
  font-size: 1.125rem;
}
.days {
  gap: 0;
}
.day,
.group :deep(.kit-disclosure) {
  border: 0;
  border-radius: 0;
  background: transparent;
}
.day,
.group + .group,
.item,
.gallery {
  border-top: 1px solid var(--border-secondary-color);
}
.day :deep(.kit-disclosure-trigger),
.group :deep(.kit-disclosure-trigger) {
  min-height: 48px;
  padding-block: 10px;
  &:hover {
    background: var(--bg-secondary-color);
  }
}
.day :deep(.kit-disclosure-copy) {
  display: flex;
  align-items: center;
  gap: 12px;
}
.day :deep(.kit-disclosure-description) {
  order: -1;
  flex: 0 0 98px;
  font-variant-numeric: tabular-nums;
}
.day :deep(.kit-disclosure-label) {
  font-weight: 500;
}
.day[open] :deep(.kit-disclosure-label) {
  color: var(--fg-accent-color);
}
.item {
  padding: 10px 12px;
}
.activity {
  display: grid;
  grid-template-columns: 98px 1fr;
  gap: 12px;
}
.activity span {
  color: var(--fg-secondary-color);
  font-size: 0.8125rem;
}
.attachments {
  display: grid;
  gap: 8px;
}
.groups {
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
  overflow: hidden;
  background: var(--bg-primary-color);
}
.group {
  position: relative;
}
.group :deep(.include) {
  position: absolute;
  left: 12px;
  top: 15px;
  z-index: 1;
}
.group :deep(.kit-disclosure-trigger) {
  padding-left: 58px;
}
.group :deep(.kit-disclosure-trigger:focus-visible) {
  outline-offset: -2px;
}
.excerpt {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.gallery {
  display: grid;
  gap: 12px;
  padding: 12px;
  grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
}
figure {
  margin: 0;
  min-width: 0;
  font-size: 0.75rem;
}
figure span {
  color: var(--fg-secondary-color);
}
figcaption {
  margin-top: 4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
@media (max-width: 480px) {
  .day :deep(.kit-disclosure-copy) {
    display: grid;
    gap: 2px;
  }
  .activity {
    grid-template-columns: 1fr;
    gap: 2px;
  }
}
[role='alert'] {
  color: var(--fg-error-color);
  white-space: pre-line;
}
@media (max-width: 480px) {
  .folder {
    padding: 12px;
  }
  .folder :deep(.kit-btn) {
    width: 100%;
  }
  .stats span {
    font-size: 0.75rem;
  }
}
</style>
