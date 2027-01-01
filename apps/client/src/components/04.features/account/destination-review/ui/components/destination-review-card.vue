<script setup lang="ts">
import type { DestinationMetricKey } from '../../composables/use-destination-reviews'
import type { DestinationReview } from '~/shared/types/models/destination-review'
import { Icon } from '@iconify/vue'
import { DialogTitle } from 'reka-ui'
import { computed, ref } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDialogWithClose, waitForDialogHistory } from '~/components/01.kit/kit-dialog-with-close'
import { KitImage } from '~/components/01.kit/kit-image'
import { KitInlineMdEditorWrapper } from '~/components/01.kit/kit-inline-md-editor'
import { KitMap } from '~/components/01.kit/kit-map'
import { METRIC_KEYS, METRIC_LABELS } from '../../composables/use-destination-reviews'
import ReviewTripLinks from './review-trip-links.vue'

interface Props {
  review: DestinationReview
  isOwner: boolean
  selectedMetrics?: DestinationMetricKey[]
}

const props = defineProps<Props>()

const emit = defineEmits<{
  edit: [review: DestinationReview]
  delete: [id: string]
}>()

const isExpanded = ref(false)
const showDescriptions = ref(false)
const openButton = ref<HTMLButtonElement | null>(null)
let pendingAction: 'edit' | 'delete' | (() => void) | null = null

const METRIC_ICONS: Record<DestinationMetricKey, string> = {
  safety: 'mdi:shield-check-outline',
  culture: 'mdi:bank-outline',
  infrastructure: 'mdi:city-variant-outline',
  food: 'mdi:silverware-fork-knife',
  prices: 'mdi:wallet-outline',
  nature: 'mdi:pine-tree',
  vibe: 'mdi:emoticon-cool-outline',
  climate: 'mdi:weather-partly-cloudy',
  people: 'mdi:account-group-outline',
  entertainment: 'mdi:glass-cocktail',
}

const METRIC_DESCRIPTIONS: Record<DestinationMetricKey, string> = {
  safety: 'Уровень преступности, комфорт и общая безопасность на улицах.',
  culture: 'Историческое наследие, музеи, театры, архитектура и традиции.',
  infrastructure: 'Качество общественного транспорта, дорог, доступность городских сервисов.',
  food: 'Местная кухня, разнообразие и качество кафе, ресторанов и продуктов в магазинах.',
  prices: 'Общая стоимость жизни, аренды жилья, развлечений и еды.',
  nature: 'Экология, чистота воздуха, наличие парков, скверов и близость к природе.',
  vibe: 'Эстетика, ритм жизни, комфорт нахождения и общая уникальная атмосфера места.',
  climate: 'Погодные условия в течение года, сезонность и количество солнечных дней.',
  people: 'Приветливость местных жителей, уровень знания английского и открытость к приезжим.',
  entertainment: 'Ночная жизнь, бары, концерты, шопинг и разнообразие активного досуга.',
}

const metrics = computed(() => METRIC_KEYS.flatMap((key) => {
  const value = props.review.metrics?.[key]
  const comment = props.review.metrics?.[`${key}_comment`]

  if (typeof value !== 'number')
    return []

  return [{ key, value, comment: typeof comment === 'string' ? comment.trim() : '' }]
}))

const averageRating = computed(() => {
  const selected = metrics.value.filter(({ key }) => !isDimmed(key))

  if (!selected.length)
    return '0.0'

  return (selected.reduce((sum, metric) => sum + metric.value, 0) / selected.length).toFixed(1)
})

const ratingValue = computed(() => Number(averageRating.value))

const ratingLevelClass = computed(() => {
  if (ratingValue.value === 0)
    return 'wreath-none'

  if (ratingValue.value < 3)
    return 'wreath-poor'

  if (ratingValue.value < 4)
    return 'wreath-average'

  return 'wreath-excellent'
})

const flagSrc = computed(() => props.review.country?.flagUrl || '')
const placeName = computed(() => {
  const { city, country, geoPlace } = props.review

  return [city || geoPlace?.primaryName, country?.name].filter(Boolean).join(', ') || 'Впечатление'
})

// KitImage сам добавляет адрес API и токен. Размер карточки не зависит от ширины экрана.
const coverSrc = computed(() => {
  const { coverUrl, coverVariants } = props.review

  return coverVariants?.medium || coverVariants?.small || coverVariants?.large || coverUrl || ''
})

const mapPoint = computed(() => {
  const { latitude, longitude } = props.review

  if (latitude == null || longitude == null)
    return null

  return {
    center: [longitude, latitude] as [number, number],
    markers: [{ id: 'review-pin', coords: { lon: longitude, lat: latitude } }],
  }
})

function getMetricColorClass(value: number) {
  if (value <= 2)
    return 'color-low'

  if (value === 3)
    return 'color-medium'

  return 'color-high'
}

function isDimmed(key: DestinationMetricKey) {
  if (!props.selectedMetrics || props.selectedMetrics.length === 0)
    return false

  return !props.selectedMetrics.includes(key)
}

function openExpanded() {
  openButton.value?.focus({ preventScroll: true })
  showDescriptions.value = false
  isExpanded.value = true
}

function closeForAction(action: 'edit' | 'delete' | (() => void)) {
  if (!isExpanded.value || (typeof action !== 'function' && !props.isOwner))
    return

  pendingAction = action
  isExpanded.value = false
}

// Дожидаемся закрытия просмотра, чтобы он не забирал фокус у формы или подтверждения.
async function onPreviewClosed() {
  const action = pendingAction
  pendingAction = null

  if (!action)
    return

  await waitForDialogHistory()

  if (!openButton.value || isExpanded.value)
    return

  if (typeof action === 'function')
    return action()

  if (!props.isOwner)
    return

  if (action === 'edit')
    emit('edit', props.review)
  else
    emit('delete', props.review.id)
}
</script>

<template>
  <div>
    <article class="review-card" @click="openExpanded">
      <div class="card-bg">
        <KitImage
          v-if="coverSrc"
          :src="coverSrc"
          :variants="review.coverVariants"
          :responsive="false"
          alt=""
        />
        <div v-else class="cover-placeholder" aria-hidden="true">
          <Icon icon="mdi:map-marker-radius-outline" />
        </div>
        <div class="bg-overlay" />
      </div>

      <KitBtn
        v-if="isOwner"
        class="edit-shortcut"
        icon="mdi:pencil-outline"
        variant="text"
        :aria-label="`Редактировать впечатление «${placeName}»`"
        data-kit-tooltip="Редактировать"
        aria-haspopup="dialog"
        @click.stop="emit('edit', review)"
      />

      <div class="mini-metrics" aria-hidden="true">
        <div
          v-for="{ key, value } in metrics"
          :key="key"
          class="mini-metric-item"
          :class="[getMetricColorClass(value), { dimmed: isDimmed(key) }]"
          :data-kit-tooltip="`${METRIC_LABELS[key]}: ${value}/5`"
        >
          <Icon :icon="METRIC_ICONS[key]" />
        </div>
      </div>

      <div class="wreath-container" :class="ratingLevelClass" aria-hidden="true">
        <div class="rating-number">
          {{ averageRating }}
        </div>
      </div>

      <h3 class="title">
        <button
          ref="openButton"
          type="button"
          class="open-review"
          aria-haspopup="dialog"
          :aria-label="`Впечатление «${placeName}», оценка ${averageRating} из 5`"
        >
          <img
            v-if="flagSrc"
            :src="flagSrc"
            class="svg-flag"
            alt=""
          >
          <span class="place-name">{{ placeName }}</span>
        </button>
      </h3>
    </article>

    <KitDialogWithClose
      v-model:visible="isExpanded"
      :title="placeName"
      :max-width="700"
    >
      <template #header>
        <DialogTitle class="dialog-custom-title">
          <img
            v-if="flagSrc"
            :src="flagSrc"
            class="svg-flag"
            alt=""
          >
          <span>{{ placeName }}</span>
        </DialogTitle>
      </template>

      <div class="dialog-content-layout" @vue:unmounted="onPreviewClosed">
        <div class="dialog-banner" :class="{ 'without-cover': !coverSrc }">
          <KitImage
            v-if="coverSrc"
            :src="coverSrc"
            :variants="review.coverVariants"
            :responsive="false"
            alt=""
          />
          <div v-else class="cover-placeholder" aria-hidden="true" />
          <div class="banner-overlay">
            <div class="wreath-container large" :class="ratingLevelClass">
              <div class="rating-number">
                {{ averageRating }}
              </div>
            </div>
            <div class="banner-rating-text">
              {{ selectedMetrics?.length && selectedMetrics.length < METRIC_KEYS.length ? 'По выбранным оценкам' : 'Средняя оценка' }}
            </div>
          </div>
        </div>

        <ReviewTripLinks
          v-if="review.trips?.length"
          :trips="review.trips"
          @navigate="closeForAction"
        />

        <div class="modal-section">
          <div class="section-header">
            <h3 class="section-title">
              <Icon icon="mdi:star-box-multiple-outline" />
              Оценки
            </h3>
            <KitBtn
              size="sm"
              variant="text"
              color="secondary"
              icon="mdi:information-outline"
              :aria-pressed="showDescriptions"
              @click="showDescriptions = !showDescriptions"
            >
              {{ showDescriptions ? 'Скрыть' : 'Пояснения' }}
            </KitBtn>
          </div>

          <div class="metrics-grid">
            <div
              v-for="{ key, value, comment } in metrics"
              :key="key"
              class="metric-item"
              :class="{ dimmed: isDimmed(key) }"
            >
              <div class="metric-header">
                <span class="metric-name">
                  <Icon :icon="METRIC_ICONS[key]" class="metric-icon" />
                  {{ METRIC_LABELS[key] }}
                </span>
                <span class="metric-value">{{ value }}/5</span>
              </div>

              <div class="progress-bar-bg">
                <div
                  class="progress-bar-fill"
                  :class="getMetricColorClass(value)"
                  :style="{ width: `${(value / 5) * 100}%` }"
                />
              </div>
              <p v-if="showDescriptions" class="metric-description">
                {{ METRIC_DESCRIPTIONS[key] }}
              </p>

              <div v-if="comment" class="metric-comment-box">
                <Icon icon="mdi:format-quote-open" class="quote-icon" />
                <span class="comment-text">{{ comment }}</span>
              </div>
            </div>
          </div>
        </div>

        <div v-if="review.content" class="modal-section">
          <div class="section-header">
            <h3 class="section-title">
              <Icon icon="mdi:text-box-outline" />
              Описание
            </h3>
          </div>
          <div class="review-text">
            <KitInlineMdEditorWrapper
              :model-value="review.content"
              readonly
            />
          </div>
        </div>

        <div v-if="mapPoint" class="modal-section">
          <div class="section-header">
            <h3 class="section-title">
              <Icon icon="mdi:map-marker-radius-outline" />
              Локация
            </h3>
          </div>
          <div class="map-section">
            <KitMap
              :center="mapPoint.center"
              :zoom="12"
              height="clamp(220px, 38dvh, 360px)"
              :markers="mapPoint.markers"
              :auto-pan="false"
            />
          </div>
        </div>
      </div>

      <template v-if="isOwner" #footer>
        <KitBtn
          icon="mdi:trash-can-outline"
          color="secondary"
          variant="outlined"
          class="delete-review"
          aria-label="Удалить впечатление"
          data-kit-tooltip="Удалить впечатление"
          aria-haspopup="dialog"
          @click="closeForAction('delete')"
        />
        <KitBtn
          icon="mdi:pencil-outline"
          class="edit-review"
          aria-haspopup="dialog"
          @click="closeForAction('edit')"
        >
          Редактировать
        </KitBtn>
      </template>
    </KitDialogWithClose>
  </div>
</template>

<style scoped lang="scss">
.review-card {
  position: relative;
  isolation: isolate;
  border-radius: var(--r-l);
  overflow: hidden;
  min-height: 240px;
  cursor: pointer;
  box-shadow: var(--s-m);
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: 1fr auto;
  gap: 12px;
  padding: 14px 16px 18px;

  .wreath-container {
    grid-area: 1 / 1;
    align-self: end;
  }

  @include hover {
    & {
      box-shadow: var(--s-l);
    }
  }
}

.card-bg {
  position: absolute;
  inset: 0;
  z-index: -1;

  .bg-overlay {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(to bottom, transparent 35%, rgba(0, 0, 0, 0.85) 100%);
  }
}

.cover-placeholder {
  display: grid;
  place-items: center;
  height: 100%;
  color: rgba(255, 255, 255, 0.65);
  font-size: 3rem;
  background:
    repeating-radial-gradient(ellipse at 50% 50%, transparent 0 13px, rgba(255, 255, 255, 0.09) 14px 15px),
    linear-gradient(135deg, #405569, #326b72 60%, #75a08a);
}

.review-card .edit-shortcut {
  position: absolute;
  top: 12px;
  left: 12px;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 1px solid rgba(255, 255, 255, 0.35);
  background: rgba(0, 0, 0, 0.65);
  color: white;
  backdrop-filter: blur(4px);

  &:hover:not(:disabled),
  &:focus-visible {
    background: rgba(0, 0, 0, 0.85);
  }
}

.mini-metrics {
  grid-area: 1 / 2;
  align-self: start;
  display: grid;
  grid-template-columns: repeat(2, 26px);
  gap: 4px;
}

.mini-metric-item {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.65);
  border: 1px solid rgba(255, 255, 255, 0.15);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  cursor: help;
  transition:
    transform 0.2s ease,
    background 0.2s ease,
    opacity 0.2s ease,
    filter 0.2s ease;

  &.color-low {
    color: #ff4d4f;
  }
  &.color-medium {
    color: #d4a373;
  }
  &.color-high {
    color: #52c41a;
  }

  &.dimmed {
    opacity: 0.3;
    filter: grayscale(100%);
  }

  @include hover {
    & {
      transform: scale(1.15);
      background: rgba(0, 0, 0, 0.7);
      opacity: 1;
      filter: grayscale(0%);
      z-index: 100;
    }
  }
}

.title {
  position: relative;
  grid-column: 1 / -1;
  margin: 0;
  font-size: 1.2rem;
  line-height: 1.2;
  font-weight: 700;
}

.open-review {
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: 100%;
  padding: 0;
  color: white;
  text-align: left;
  font: inherit;
  text-shadow: 0 2px 4px rgba(0, 0, 0, 0.5);
}

.open-review:focus-visible,
.edit-shortcut:focus-visible {
  outline: 2px solid white;
  outline-offset: 4px;
}

.place-name {
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
}

.svg-flag {
  width: 26px;
  height: 18px;
  flex: none;
  object-fit: cover;
  border-radius: 2px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
}

.wreath-container {
  position: relative;
  width: 46px;
  height: 46px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(4px);
  border: 2px solid currentColor;

  .rating-number {
    font-size: 1.1rem;
    font-weight: 800;
    z-index: 2;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
  }

  &.large {
    width: 64px;
    height: 64px;
    border-width: 3px;
    .rating-number {
      font-size: 1.5rem;
    }
  }

  &.wreath-none {
    color: var(--fg-secondary-color);
    border-color: rgba(255, 255, 255, 0.2);
  }
  &.wreath-poor {
    color: #ff4d4f;
  }
  &.wreath-average {
    color: #d4a373;
  }
  &.wreath-excellent {
    color: #ffd700;
    box-shadow: 0 0 10px rgba(255, 215, 0, 0.2);
  }
}

/* --- Стили для внутреннего диалога --- */
.dialog-custom-title {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 1.2rem;
  color: var(--fg-primary-color);
}

.dialog-content-layout {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.dialog-banner {
  position: relative;
  height: clamp(148px, 24dvh, 220px);
  border-radius: var(--r-m);
  overflow: hidden;

  &.without-cover {
    height: 104px;
  }

  .banner-overlay {
    position: absolute;
    inset: 0;
    background: linear-gradient(to bottom, transparent 50%, rgba(0, 0, 0, 0.85) 100%);
    display: flex;
    align-items: flex-end;
    padding: 16px;
    pointer-events: none;
  }

  .wreath-container {
    flex: none;
  }

  .banner-rating-text {
    color: white;
    font-size: 1.1rem;
    font-weight: 600;
    margin-left: 16px;
    margin-bottom: 6px;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.8);
  }
}

.modal-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.section-header {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  justify-content: space-between;
  flex-wrap: wrap;
  border-bottom: 1px solid var(--border-secondary-color);
  padding-bottom: 10px;
}

.section-title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 600;
  color: var(--fg-primary-color);
  display: flex;
  align-items: center;
  gap: 8px;

  .iconify {
    color: var(--fg-accent-color);
    font-size: 1.4rem;
  }
}

.metric-description {
  margin: 8px 0 0;
  color: var(--fg-secondary-color);
  font-size: 0.85rem;
  line-height: 1.5;
}

.edit-review {
  @include media-down(sm) {
    flex: 1;
  }
}

.delete-review.kit-btn {
  color: var(--fg-error-color);
  margin-right: auto;
  width: 46px;
}

.dialog-content-layout .kit-btn:focus-visible,
.delete-review:focus-visible,
.edit-review:focus-visible {
  outline: 2px solid var(--fg-accent-color);
  outline-offset: -3px;
}

.metrics-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
  gap: 16px 20px;
}

.metric-item {
  display: flex;
  flex-direction: column;
  transition:
    filter 0.3s ease,
    opacity 0.3s ease;

  &.dimmed {
    opacity: 0.4;
    filter: grayscale(100%);
  }

  .metric-header {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    justify-content: space-between;
    font-size: 0.95rem;
    font-weight: 600;
    margin-bottom: 8px;
    color: var(--fg-primary-color);

    .metric-name {
      display: flex;
      align-items: center;
      gap: 8px;

      .metric-icon {
        color: var(--fg-secondary-color);
        font-size: 1.1rem;
      }
    }
  }

  .progress-bar-bg {
    height: 8px;
    background: var(--bg-tertiary-color);
    border-radius: var(--r-full);
    overflow: hidden;
  }

  .progress-bar-fill {
    height: 100%;
    border-radius: var(--r-full);
    &.color-low {
      background: #ff4d4f;
    }
    &.color-medium {
      background: #d4a373;
    }
    &.color-high {
      background: #52c41a;
    }
  }

  .metric-comment-box {
    margin-top: 10px;
    background: var(--bg-secondary-color);
    border-left: 3px solid var(--fg-accent-color);
    border-radius: 0 var(--r-s) var(--r-s) 0;
    padding: 10px 12px;
    display: flex;
    gap: 10px;
    align-items: flex-start;

    .quote-icon {
      color: var(--fg-accent-color);
      font-size: 1.2rem;
      flex-shrink: 0;
      opacity: 0.8;
      margin-top: -2px;
    }

    .comment-text {
      overflow-wrap: anywhere;
      white-space: pre-wrap;
      font-size: 0.85rem;
      color: var(--fg-primary-color);
      font-style: italic;
      line-height: 1.4;
      margin: 0;
    }
  }
}

.map-section {
  border-radius: var(--r-m);
  overflow: hidden;
  border: 1px solid var(--border-secondary-color);
}

.review-text {
  font-size: 0.9rem;
  line-height: 1.6;
  color: var(--fg-primary-color);
  background: var(--bg-secondary-color);
  padding: 16px 20px;
  border-radius: var(--r-m);
  border-left: 4px solid var(--fg-accent-color);

  :deep(.ProseMirror p) {
    font-size: 0.9rem;
    line-height: 1.5;
  }
}
</style>
