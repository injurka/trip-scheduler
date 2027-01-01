<script setup lang="ts">
import type { DestinationMetricKey } from '../../composables/use-destination-reviews'
import type { Country, DestinationReview } from '~/shared/types/models/destination-review'
import { Icon } from '@iconify/vue'
import { computed, ref, watch } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDialogMount, KitDialogWithClose } from '~/components/01.kit/kit-dialog-with-close'
import { KitDisclosure } from '~/components/01.kit/kit-disclosure'
import { KitFileInput } from '~/components/01.kit/kit-file-input'
import { KitInlineMdEditorWrapper } from '~/components/01.kit/kit-inline-md-editor'
import { KitInput } from '~/components/01.kit/kit-input'
import { KitMap } from '~/components/01.kit/kit-map'
import { KitRadioGroup } from '~/components/01.kit/kit-radio-group'
import { KitSelectWithSearch } from '~/components/01.kit/kit-select-with-search'
import { GeoPlacePicker } from '~/components/03.domain/geo-place-picker'
import { useConfirm } from '~/shared/composables/use-confirm'
import { METRIC_KEYS, METRIC_LABELS } from '../../composables/use-destination-reviews'
import { useReviewEditor } from '../../composables/use-review-editor'
import { REVIEW_COVER_MAX_BYTES, REVIEW_COVER_MAX_SIDE } from '../../lib/prepare-review-cover'
import { tripSelectionLabel } from '../../lib/review-trips'
import ReviewTripsDialog from './review-trips-dialog.vue'

interface Props {
  countries: Country[]
  loadingCountries: boolean
  review: DestinationReview | null
}

const props = defineProps<Props>()
const emit = defineEmits<{
  saved: [review: DestinationReview]
  retryCountries: []
}>()
const visible = defineModel<boolean>('visible', { required: true })

const confirm = useConfirm()
const {
  form,
  trips,
  file,
  operation,
  coverError,
  coordinates,
  hasPlace,
  canSave,
  hasChanges,
  selectCountry,
  selectCity,
  setPin,
  chooseCover,
  restoreCover,
  save,
} = useReviewEditor(props.review)

const steps = ['Место', 'Фото', 'Оценки', 'Отзыв']
const scores = [1, 2, 3, 4, 5].map(value => ({ value, label: String(value) }))
const step = ref(1)
const pickingTrips = ref(false)
const expandedComments = ref(new Set(METRIC_KEYS.filter(key => form.comments[key])))
const mapCenter = ref<[number, number]>(coordinates.value ?? [20, 45])
const editor = ref<InstanceType<typeof KitInlineMdEditorWrapper> | null>(null)
const editorTouched = ref(false)
const confirming = ref(false)

const countryOptions = computed(() => props.countries.map(country => ({
  value: country.id,
  label: country.name,
  flagUrl: country.flagUrl,
})))
const tripSummary = computed(() => tripSelectionLabel(trips.value.length, trips.value.reduce((sum, trip) => sum + trip.dates.length, 0), trips.value[0]?.title))
const locationName = computed(() => [
  form.city?.name,
  props.countries.find(country => country.id === form.countryId)?.name || form.city?.countryName,
].filter(Boolean).join(', '))
const markers = computed(() => coordinates.value
  ? [{ id: 'pin', coords: { lon: coordinates.value[0], lat: coordinates.value[1] } }]
  : [])
const average = computed(() => (METRIC_KEYS.reduce((sum, key) => sum + form.metrics[key], 0) / METRIC_KEYS.length).toFixed(1))
const busy = computed(() => !!operation.value || confirming.value)
const progress = computed(() => {
  if (operation.value === 'preparing')
    return 'Сжимаем фото…'

  if (operation.value === 'uploading')
    return 'Загружаем фото…'

  return 'Сохраняем…'
})

watch(() => form.city?.id, centerMap)

function centerMap() {
  if (coordinates.value)
    mapCenter.value = coordinates.value
}
function syncEditor() {
  if (editorTouched.value && editor.value) {
    form.content = editor.value.getMarkdown() ?? form.content
    editorTouched.value = false
  }
}
function goTo(target: number) {
  if (busy.value || coverError.value || (target > 1 && !canSave.value))
    return

  syncEditor()

  if (target === 1)
    centerMap()

  step.value = target
}
function toggleComment(key: DestinationMetricKey) {
  if (expandedComments.value.has(key))
    expandedComments.value.delete(key)
  else
    expandedComments.value.add(key)
}
async function requestClose() {
  if (busy.value)
    return

  syncEditor()

  if (hasChanges.value) {
    confirming.value = true
    const discard = await confirm({
      title: 'Закрыть без сохранения?',
      description: 'Изменения в этом впечатлении будут потеряны.',
      confirmText: 'Не сохранять',
      type: 'danger',
    })
    confirming.value = false

    if (!discard)
      return
  }

  visible.value = false
}
async function submit() {
  if (busy.value)
    return

  syncEditor()
  const saved = await save()

  if (saved) {
    visible.value = false
    emit('saved', saved)
  }
}
</script>

<template>
  <KitDialogWithClose
    :visible="visible"
    :title="review ? 'Редактировать впечатление' : 'Добавить впечатление'"
    content-class="review-editor"
    :max-width="580"
    :persistent="busy"
    @update:visible="requestClose"
  >
    <div class="wizard" :aria-busy="!!operation">
      <nav class="steps" aria-label="Шаги формы">
        <button
          v-for="(label, i) in steps"
          :key="label"
          class="step"
          type="button"
          :class="{ completed: i + 1 < step }"
          :aria-current="step === i + 1 ? 'step' : undefined"
          :disabled="busy || !!coverError || (i > 0 && !canSave)"
          @click="goTo(i + 1)"
        >
          <span class="step-number" aria-hidden="true">
            <Icon v-if="i + 1 < step" icon="mdi:check" />
            <template v-else>{{ i + 1 }}</template>
          </span>
          {{ label }}
        </button>
      </nav>

      <div
        :key="step"
        class="step-content"
        :class="{ location: step === 1 }"
        :inert="busy"
      >
        <template v-if="step === 1">
          <KitSelectWithSearch
            :model-value="form.countryId"
            :items="countryOptions"
            :loading="loadingCountries"
            label="Страна"
            :placeholder="form.type === 'city' ? 'Все страны' : 'Выберите страну'"
            icon="mdi:earth"
            @update:model-value="selectCountry"
          >
            <template #item="{ item }">
              <img
                v-if="item.flagUrl"
                :src="item.flagUrl"
                class="dropdown-flag"
                alt=""
              >
              <span>{{ item.label }}</span>
            </template>
          </KitSelectWithSearch>
          <KitBtn
            v-if="!countries.length && !loadingCountries"
            variant="text"
            size="sm"
            @click="emit('retryCountries')"
          >
            Загрузить список стран повторно
          </KitBtn>
          <GeoPlacePicker
            v-if="form.type === 'city'"
            :key="form.countryId"
            :model-value="form.city"
            :country-id="form.countryId || undefined"
            label="Город или место"
            placeholder="Город, посёлок или остров"
            icon="mdi:city-variant-outline"
            @update:model-value="selectCity"
          />

          <div v-if="!hasPlace" class="location-placeholder">
            <Icon icon="mdi:map-marker-radius-outline" />
            <template v-if="form.city && !form.city.countryId">
              <strong>Для этого места нет страны в справочнике</strong>
              <p class="hint">
                Сначала выберите страну и найдите место в её списке.
              </p>
            </template>
            <template v-else-if="form.type === 'city'">
              <strong>Выберите место из списка</strong>
              <p class="hint">
                Страна и точка на карте заполнятся автоматически.
              </p>
            </template>
            <strong v-else>Выберите страну</strong>
          </div>
          <template v-else>
            <button
              v-if="form.type === 'city' && form.city"
              type="button"
              class="trip-picker"
              aria-haspopup="dialog"
              @click="pickingTrips = true"
            >
              <Icon icon="mdi:bag-suitcase-outline" />
              <span>
                <strong>Путешествия и дни</strong>
                <span v-if="trips.length" class="trip-summary">{{ tripSummary }}</span>
              </span>
              <Icon :icon="trips.length ? 'mdi:chevron-right' : 'mdi:plus'" />
            </button>
            <KitDisclosure compact icon="mdi:crosshairs-gps" label="Уточнить координаты">
              <div class="coordinates">
                <KitInput
                  v-model="form.latitude"
                  label="Широта"
                  type="number"
                  min="-90"
                  max="90"
                  step="any"
                  size="sm"
                  @change="centerMap"
                />
                <KitInput
                  v-model="form.longitude"
                  label="Долгота"
                  type="number"
                  min="-180"
                  max="180"
                  step="any"
                  size="sm"
                  @change="centerMap"
                />
              </div>
            </KitDisclosure>
            <p v-if="!coordinates" class="hint error" role="alert">
              Укажите широту от −90 до 90 и долготу от −180 до 180.
            </p>
            <KitMap
              enable-search
              :center="mapCenter"
              :zoom="form.type === 'city' ? 11 : 4"
              :markers="markers"
              height="188px"
              :auto-pan="false"
              :with-external-maps="false"
              @click="setPin"
            />
          </template>
        </template>

        <template v-else-if="step === 2">
          <h3>Обложка карточки</h3>
          <p class="hint">
            Фото необязательно. Перед загрузкой сожмём его до {{ REVIEW_COVER_MAX_BYTES / 1024 }} КБ и {{ REVIEW_COVER_MAX_SIDE }} пикселей по длинной стороне.
          </p>
          <KitFileInput
            :model-value="file"
            :preview-url="form.coverVariants?.medium || form.coverUrl"
            :disabled="busy"
            accept="image/*"
            class="cover"
            @update:model-value="chooseCover"
          >
            Выберите фото
            <template #supported-formats>
              JPEG, PNG, WebP
            </template>
          </KitFileInput>
          <div v-if="coverError" class="cover-error">
            <p role="alert" class="hint error">
              {{ coverError }}
            </p>
            <KitBtn size="sm" variant="subtle" @click="coverError = ''">
              {{ file || form.coverUrl ? 'Оставить текущее фото' : 'Продолжить без фото' }}
            </KitBtn>
          </div>
          <KitBtn
            v-if="review?.coverUrl && (file || form.coverUrl !== review.coverUrl)"
            size="sm"
            variant="text"
            icon="mdi:undo"
            @click="restoreCover"
          >
            Вернуть прежнее фото
          </KitBtn>
        </template>

        <template v-else-if="step === 3">
          <p class="hint">
            От 1 до 5, где 5 — лучшая оценка. Комментарии необязательны.
          </p>
          <div v-for="key in METRIC_KEYS" :key="key" class="metric">
            <div class="metric-header">
              <strong>{{ METRIC_LABELS[key] }}</strong>
              <KitBtn
                size="sm"
                variant="text"
                :color="form.comments[key] ? 'primary' : 'secondary'"
                :icon="expandedComments.has(key) ? 'mdi:chevron-up' : 'mdi:comment-text-outline'"
                :aria-expanded="expandedComments.has(key)"
                :aria-label="`Комментарий к оценке «${METRIC_LABELS[key]}»`"
                @click="toggleComment(key)"
              >
                Комментарий
              </KitBtn>
            </div>
            <KitRadioGroup
              v-model="form.metrics[key]"
              :options="scores"
              :aria-label="METRIC_LABELS[key]"
              orientation="horizontal"
              class="scores"
            />
            <KitInput
              v-if="expandedComments.has(key)"
              v-model="form.comments[key]"
              type="textarea"
              placeholder="Что повлияло на оценку?"
              :aria-label="`Комментарий — ${METRIC_LABELS[key]}`"
              size="sm"
            />
          </div>
        </template>

        <template v-else>
          <div class="summary">
            <Icon icon="mdi:map-marker-outline" />
            <strong>{{ locationName }}</strong>
            <span class="average"><Icon icon="mdi:star" />{{ average }} / 5</span>
          </div>
          <h3>Отзыв</h3>
          <p class="hint">
            Этот шаг можно пропустить.
          </p>
          <KitInlineMdEditorWrapper
            ref="editor"
            v-model="form.content"
            class="review-text"
            placeholder="Что запомнилось больше всего?"
            @input.capture="editorTouched = true"
          />
        </template>
      </div>
    </div>

    <KitDialogMount v-if="form.city" :open="pickingTrips">
      <ReviewTripsDialog
        v-model:visible="pickingTrips"
        v-model="trips"
        :city-id="form.city.id"
        :city-name="form.city.name"
      />
    </KitDialogMount>

    <template #footer>
      <div v-if="operation" class="progress" role="status">
        <Icon icon="mdi:loading" /> {{ progress }}
      </div>
      <div v-else class="actions">
        <KitBtn
          v-if="step > 1"
          variant="text"
          color="secondary"
          :disabled="busy || !!coverError"
          @click="goTo(step - 1)"
        >
          Назад
        </KitBtn>
        <KitBtn
          v-if="step < steps.length"
          :variant="review ? 'outlined' : 'solid'"
          :class="{ primary: !review }"
          :disabled="!canSave || busy"
          @click="goTo(step + 1)"
        >
          Далее
        </KitBtn>
        <KitBtn
          v-if="review || step === steps.length"
          class="primary"
          :disabled="!canSave || busy"
          @click="submit"
        >
          Сохранить
        </KitBtn>
      </div>
    </template>
  </KitDialogWithClose>
</template>

<style scoped lang="scss">
:global(.dialog-content-wrapper.review-editor) {
  height: 720px;
  gap: 12px;
}

:global(.review-editor .dialog-footer) {
  margin-top: 0;
  padding-top: 12px;
}

:global(.review-editor .dialog-body) {
  overflow: hidden;
}

.wizard {
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: 100%;
}

.steps {
  display: flex;
  flex-shrink: 0;
}

.step {
  display: flex;
  position: relative;
  flex-direction: column;
  align-items: center;
  flex: 1;
  gap: 4px;
  color: var(--fg-secondary-color);
  font-weight: 500;
  font-size: 0.81rem;
  background: none;
  border: 0;
  padding: 2px;
  border-radius: var(--r-s);
  cursor: pointer;

  &:disabled {
    cursor: default;
  }

  &:not(:last-child)::after {
    content: '';
    position: absolute;
    height: 2px;
    top: 16px;
    left: calc(50% + 20px);
    width: calc(100% - 40px);
    background: var(--border-secondary-color);
  }

  &[aria-current] {
    color: var(--fg-primary-color);
    font-weight: 700;
  }

  &.completed::after {
    background: var(--fg-accent-color);
  }

  &[aria-current] .step-number,
  &.completed .step-number {
    background: var(--fg-accent-color);
    color: var(--fg-inverted-color);
  }
}

.step-number {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  font-weight: 600;
  font-size: 0.91rem;
  background: var(--bg-tertiary-color);
}

.step-content {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 2px var(--dialog-scroll-inset) 2px 0;
  margin-right: calc(-1 * var(--dialog-scroll-inset));
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 12px;

  > * {
    flex-shrink: 0;
  }

  // Внутри прокручиваемой формы над полями нет места для списка, открытого вверх.
  :deep(.geo-place-picker__menu.is-open-up),
  :deep(.dropdown-panel.is-open-up) {
    top: calc(100% + 4px);
    bottom: auto;
  }

  &:has(.geo-place-picker__input:focus) {
    scroll-padding-bottom: 86px;
  }

  h3 {
    margin: 0;
    font-size: 1.0625rem;
    color: var(--fg-primary-color);
  }
}

.hint {
  margin: 0;
  font-size: 0.875rem;
  line-height: 1.45;
  color: var(--fg-secondary-color);
}

.error {
  color: var(--fg-error-color);
}

.dropdown-flag {
  width: 24px;
  height: 16px;
  object-fit: cover;
  border-radius: 2px;
}

.trip-picker {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 10px;
  align-items: center;
  padding: 10px 12px;
  min-height: 46px;
  text-align: left;
  font-size: 0.9375rem;
  background: var(--bg-primary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
  color: var(--fg-primary-color);
  cursor: pointer;

  .iconify {
    color: var(--fg-accent-color);
    font-size: 1.25rem;
  }

  > span {
    min-width: 0;
  }
}

.trip-summary {
  display: block;
  color: var(--fg-secondary-color);
  font-size: 0.8125rem;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  margin-top: 3px;
}

.location-placeholder {
  flex-grow: 1;
  min-height: 130px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
  padding: 12px;
  border-radius: var(--r-m);
  background: var(--bg-secondary-color);
  color: var(--fg-primary-color);
  font-size: 0.95rem;

  .iconify {
    color: var(--fg-accent-color);
    font-size: 2.25rem;
  }

  .hint {
    max-width: 30ch;
  }
}

.coordinates {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.cover {
  padding: 12px;

  :deep(.preview-image) {
    height: clamp(140px, 26dvh, 240px);
    object-fit: cover;
  }

  &.has-preview :deep(.file-input-icon),
  &.has-preview :deep(.supported-formats),
  :deep(.file-name),
  &.has-preview:not(:has(.file-size)) :deep(.file-meta) {
    display: none;
  }
}

.cover-error {
  text-align: center;

  .hint {
    margin-bottom: 6px;
  }
}

.metric {
  display: grid;
  gap: 6px;
  padding: 0 2px 12px;
  border-bottom: 1px solid var(--border-secondary-color);
}

.metric-header,
.summary,
.average {
  display: flex;
  gap: 8px;
  align-items: center;
}

.metric-header {
  justify-content: space-between;
  color: var(--fg-primary-color);
  font-size: 0.95rem;

  .kit-btn {
    padding-inline: 4px;
  }
}

.scores {
  &.is-horizontal {
    gap: 8px;
    flex-wrap: nowrap;
  }

  &.is-horizontal :deep(.kit-radio-item) {
    min-width: 0;
    min-height: 42px;
    padding: 4px;
    justify-content: center;
    background: var(--bg-secondary-color);

    &[data-state='checked'] {
      background: var(--fg-accent-color);
      border-color: var(--fg-accent-color);

      .item-label {
        color: var(--fg-inverted-color);
      }
    }

    &:focus-visible {
      outline: 2px solid var(--fg-accent-color);
      outline-offset: 1px;
    }

    .item-main-content {
      flex: none;
    }

    .item-radio-circle {
      display: none;
    }
  }
}

.summary {
  color: var(--fg-primary-color);
  padding: 12px;
  border-radius: var(--r-m);
  background: var(--bg-secondary-color);
  overflow-wrap: anywhere;
  font-size: 0.94rem;

  .iconify {
    color: var(--fg-accent-color);
    flex-shrink: 0;
    font-size: 1.15rem;
  }
}

.average {
  margin-left: auto;
  white-space: nowrap;
}

.review-text {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  min-height: 140px;
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-s);
  padding: 8px;

  :deep(.kit-inline-md-editor-minimal),
  :deep(.milkdown) {
    flex: 1;
    display: flex;
    flex-direction: column;
  }

  :deep(.ProseMirror) {
    flex: 1;
  }

  &:focus-within {
    border-color: var(--border-focus-color);
  }
}

.actions,
.progress {
  display: flex;
  align-items: center;
  width: 100%;
  min-height: 46px;
  gap: 8px;
}

.actions {
  .primary {
    margin-left: auto;
    min-width: 120px;
  }

  @include media-down(sm) {
    .kit-btn {
      padding-inline: 10px;
    }
  }
}

.progress {
  justify-content: center;
  color: var(--fg-secondary-color);

  .iconify {
    font-size: 1.3rem;
    color: var(--fg-accent-color);
    animation: spin 1s linear infinite;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 374px) {
  :global(.review-editor .dialog-title) {
    white-space: normal;
    font-size: 1rem;
    line-height: 1.25;
  }
}

@include media-down(sm) {
  .step-content :deep(input),
  .step-content :deep(textarea),
  .review-text :deep(.ProseMirror) {
    font-size: 1rem;
  }
}

:global(html.is-keyboard-open .review-editor .steps) {
  display: none;
}

@media (max-height: 790px) {
  .step-content.location {
    gap: 8px;
  }

  .wizard {
    gap: 8px;
  }

  :global(.dialog-content-wrapper.review-editor) {
    gap: 8px;
  }
}

@media (max-height: 500px) {
  .step-number,
  .step::after {
    display: none;
  }

  .step {
    min-height: 36px;
    justify-content: center;

    &[aria-current] {
      background: var(--bg-secondary-color);
    }
  }
}
</style>
