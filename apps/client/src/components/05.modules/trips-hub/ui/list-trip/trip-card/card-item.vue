<script setup lang="ts">
import type { ITrip } from '../../../models/types'
import type { KitDropdownItem } from '~/components/01.kit/kit-dropdown'
import type { Trip, TripSection, UpdateTripInput } from '~/shared/types/models/trip'
import { Icon } from '@iconify/vue'
import { KitAnimatedTooltip } from '~/components/01.kit/kit-animated-tooltip'
import { KitAvatar } from '~/components/01.kit/kit-avatar'
import { KitDialogMount } from '~/components/01.kit/kit-dialog-with-close'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { KitImage } from '~/components/01.kit/kit-image'
import { KitTooltip } from '~/components/01.kit/kit-tooltip'
import { TripCommentsWidget } from '~/components/04.features/trip-info/trip-comments'
import { TripEditInfoDialog } from '~/components/04.features/trip-info/trip-edit-info-dialog'
import { AppRoutePaths } from '~/shared/constants/routes'
import { CommentParentType } from '~/shared/types/models/comment'
import { TripsHubKey } from '../../../composables'

interface Props extends Omit<ITrip, 'userId' | 'sections' | 'createdAt' | 'updatedAt' | 'cities'> {
  userId?: string
  sections?: TripSection[]
  createdAt?: string
  updatedAt?: string
  isHighlight?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  participants: () => [],
  tags: () => [],
  isHighlight: false,
})

const router = useRouter()
const confirm = useConfirm()

const tripsHub = inject(TripsHubKey)
const isMoreMenuOpen = ref(false)
const isEditModalOpen = ref(false)

const cities = computed(() => [...(props.cityRefs ?? [])]
  .sort((a, b) => a.position - b.position)
  .map(place => place.name))
const moreMenuItems = computed((): KitDropdownItem<string>[] => [
  { value: 'edit', label: 'Редактировать', icon: 'mdi:pencil-outline' },
  { value: 'delete', label: 'Удалить', icon: 'mdi:trash-can-outline', isDestructive: true },
])
const formattedDates = computed(() => {
  const start = new Date(props.startDate)
  const end = new Date(props.endDate)

  const formatter = new Intl.DateTimeFormat('ru', {
    day: 'numeric',
    month: 'long',
  })

  if (start.getFullYear() === end.getFullYear()) {
    return `${formatter.format(start)} – ${formatter.format(end)} ${start.getFullYear()}`
  }

  return `${formatter.format(start)} ${start.getFullYear()} – ${formatter.format(end)} ${end.getFullYear()}`
})
const statusInfo = computed(() => {
  switch (props.status) {
    case 'completed':
      return { text: 'Завершено', class: 'completed', icon: 'mdi:check-circle-outline' }
    case 'planned':
      return { text: 'Запланировано', class: 'planned', icon: 'mdi:calendar-check-outline' }
    default:
      return { text: 'Черновик', class: 'draft', icon: 'mdi:pencil-circle-outline' }
  }
})
const formattedBudget = computed(() => {
  if (!props.budget || !props.currency)
    return null

  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: props.currency,
    minimumFractionDigits: 0,
  }).format(props.budget)
})
const visibilityIcon = computed(() => {
  switch (props.visibility) {
    case 'public':
      return { icon: 'mdi:earth', title: 'Публичное путешествие' }
    case 'private':
      return { icon: 'mdi:account-multiple-outline', title: 'Доступно по ссылке' }
    default:
      return { icon: 'mdi:lock-outline', title: 'Приватное путешествие' }
  }
})
const tripData = computed<Trip>(() => ({
  id: props.id,
  userId: props.userId ?? '',
  title: props.title,
  imageUrl: props.imageUrl,
  description: props.description,
  descriptionShort: props.descriptionShort,
  startDate: props.startDate,
  endDate: props.endDate,
  cityRefs: props.cityRefs ?? [],
  status: props.status,
  budget: props.budget,
  currency: props.currency,
  participants: props.participants,
  tags: props.tags,
  visibility: props.visibility,
  createdAt: props.createdAt ?? new Date().toISOString(),
  updatedAt: props.updatedAt ?? new Date().toISOString(),
  sections: props.sections ?? [],
}))

function goTo() {
  router.push(AppRoutePaths.Trip.Info(`${props.id}`))
}
function navigateToProfile(userId: string) {
  router.push(AppRoutePaths.User.Profile(userId))
}
async function handleDelete() {
  const isConfirmed = await confirm({
    title: 'Удалить путешествие?',
    description: 'Это действие необратимо. Все дни, планы и воспоминания, связанные с этим путешествием, будут удалены.',
    type: 'danger',
    confirmText: 'Удалить',
  })

  if (isConfirmed && tripsHub) {
    tripsHub.deleteTrip(props.id)
  }
}
function handleEdit() {
  isEditModalOpen.value = true
}
function handleSave(updatedData: UpdateTripInput) {
  if (tripsHub) {
    tripsHub.updateTripInList({ id: props.id, ...updatedData })
  }
}
function handleMenuAction(action: string) {
  if (action === 'edit')
    handleEdit()
  else if (action === 'delete')
    handleDelete()
}
</script>

<template>
  <div class="travel-card-wrapper" :class="{ 'more-menu-open': isMoreMenuOpen, 'is-highlighted': isHighlight }">
    <div class="travel-card" @click="goTo">
      <div v-if="isHighlight" class="trip-glow" aria-hidden="true">
        <div class="trip-glow-trace" />
      </div>
      <div class="card-image-container">
        <KitImage
          v-if="imageUrl"
          :src="imageUrl"
          :alt="title"
          smooth-loading
          class="card-image"
        />
        <div v-else class="card-no-image">
          <Icon icon="mdi:map-legend" />
        </div>
        <div class="image-overlay" />

        <div class="card-header-row">
          <div class="header-badges">
            <div v-if="isHighlight" class="active-trip-badge">
              <Icon icon="mdi:fire" class="badge-icon" />
              <span>Идёт сейчас</span>
            </div>

            <div v-else class="trip-status" :class="statusInfo.class">
              <Icon :icon="statusInfo.icon" />
              {{ statusInfo.text }}
            </div>
            <KitTooltip :text="visibilityIcon.title">
              <div class="card-visibility" :aria-label="visibilityIcon.title" role="img">
                <Icon :icon="visibilityIcon.icon" />
              </div>
            </KitTooltip>
          </div>

          <div class="card-actions" @click.stop>
            <KitTooltip text="Еще">
              <KitDropdown
                v-model:open="isMoreMenuOpen"
                align="end"
                :items="moreMenuItems"
                @update:model-value="handleMenuAction"
              >
                <template #trigger>
                  <button class="action-btn" aria-label="Еще действия">
                    <Icon icon="mdi:dots-vertical" />
                  </button>
                </template>
              </KitDropdown>
            </KitTooltip>
          </div>
        </div>

        <div class="cover-caption">
          <h3 class="card-title">
            {{ title }}
          </h3>
          <div class="trip-dates">
            <Icon icon="mdi:calendar-month-outline" />
            {{ formattedDates }}
          </div>
        </div>
      </div>

      <div class="card-content">
        <div v-if="cities.length" class="trip-route" :data-kit-tooltip="cities.join(' → ')">
          <Icon icon="mdi:map-marker-path" />
          <span>{{ cities.join(' → ') }}</span>
        </div>
        <div v-if="descriptionShort" class="card-description" :data-kit-tooltip="descriptionShort">
          {{ descriptionShort }}
        </div>

        <div class="card-footer">
          <div class="card-participants">
            <div v-if="participants.length" class="participants-list">
              <KitAnimatedTooltip
                v-for="participant in participants"
                :key="participant.id"
                :name="participant.name"
                :offset="10"
                class="participant-wrapper"
              >
                <KitAvatar
                  :name="participant.name"
                  :src="participant.avatarUrl"
                  class="clickable-avatar"
                  @click.stop="navigateToProfile(participant.id)"
                />
              </KitAnimatedTooltip>

              <KitAvatar
                v-if="participants.length > 3"
                class="participant-avatar"
                is-more
              >
                +{{ participants.length - 3 }}
              </KitAvatar>
            </div>
            <div v-else class="no-participants">
              <Icon icon="mdi:account-outline" />
              <span>Нет участников</span>
            </div>
          </div>

          <div class="card-footer-right">
            <span v-if="formattedBudget" class="trip-budget">
              <Icon icon="mdi:wallet-outline" />
              {{ formattedBudget }}
            </span>
            <TripCommentsWidget
              :parent-id="id"
              :parent-type="CommentParentType.TRIP"
              @click.stop
            />
          </div>
        </div>
      </div>
    </div>

    <KitDialogMount :open="isEditModalOpen">
      <TripEditInfoDialog
        v-model:visible="isEditModalOpen"
        :trip="tripData"
        @save="handleSave"
      />
    </KitDialogMount>
  </div>
</template>

<style scoped lang="scss">
.clickable-avatar {
  cursor: pointer;
  transition: transform 0.2s ease;

  @include hover {
    & {
      transform: scale(1.1);
      z-index: 20;
    }
  }
}

.travel-card-wrapper {
  padding: 8px;
  border-radius: var(--r-xl);
  transition: all 0.3s ease-in-out;

  &:hover {
    background-color: var(--bg-hover-color);
  }

  &.is-highlighted {
    container-type: inline-size;
    padding: 0 8px;
    background: transparent;

    .card-actions {
      opacity: 1;
      transform: none;
    }

    @container (min-width: 680px) {
      .card-content {
        display: grid;
        grid-template-columns: minmax(0, 1fr) fit-content(50%);
        align-items: center;
        gap: 4px 20px;
        padding: 12px 16px;
      }

      .card-footer {
        grid-column: 2;
        grid-row: 1 / span 2;
        margin: 0;
        padding: 0;
        border: 0;
        gap: 16px;
      }
    }

    @container (max-width: 479px) {
      .card-image-container {
        min-height: 164px;
        padding: 10px 12px;
      }

      .card-title {
        font-size: 1.15rem;
      }

      .action-btn {
        width: 44px;
        height: 44px;
      }

      .card-content {
        padding: 10px 12px;
      }
    }
  }
}

// Два блика за один оборот по очереди проходят над плашкой.
$glow-interval: 8s;

@keyframes trip-orbit {
  from {
    offset-distance: 0%;
  }
  to {
    offset-distance: 100%;
  }
}

@keyframes badge-glint {
  from {
    transform: translateX(-80%);
  }
  18%,
  to {
    transform: translateX(80%);
  }
}

.trip-glow {
  position: absolute;
  inset: -3px;
  z-index: 2;
  pointer-events: none;
  filter: drop-shadow(0 0 3px var(--fg-accent-color)) drop-shadow(0 0 9px rgba(var(--fg-accent-color-rgb), 0.7));
}

@supports (mask-composite: exclude) and (offset-path: inset(0 round 1px)) {
  .trip-glow-trace {
    position: absolute;
    inset: 0;
    overflow: hidden;
    border-radius: calc(var(--r-l) + 2px);
    padding: 2px;
    mask:
      linear-gradient(black 0 0) content-box,
      linear-gradient(black 0 0);
    mask-composite: exclude;

    &::before,
    &::after {
      content: '';
      position: absolute;
      width: min(440px, 85%);
      aspect-ratio: 1;
      offset-path: inset(1px round var(--r-l));
      offset-rotate: 0deg;
      background: radial-gradient(
        closest-side,
        #fff8df,
        var(--fg-highlight-color) 16%,
        var(--fg-accent-color) 40%,
        transparent
      );

      @media (prefers-reduced-motion: no-preference) {
        animation: trip-orbit ($glow-interval * 2) linear infinite;
      }
    }

    &::after {
      animation-delay: -$glow-interval;
      offset-distance: 50%;
    }
  }
}

.travel-card {
  display: flex;
  flex-direction: column;
  width: 100%;
  background-color: var(--bg-secondary-color);
  border-radius: var(--r-l);
  box-shadow: var(--s-xs);
  cursor: pointer;
  transition:
    transform 0.3s ease,
    box-shadow 0.3s ease;
  border: 1px solid var(--border-secondary-color);

  @media (hover: hover) and (pointer: fine) {
    .travel-card-wrapper:hover & {
      box-shadow: var(--s-m);
      border-color: var(--border-primary-color);
    }
  }

  .travel-card-wrapper.is-highlighted & {
    position: relative;
    border-color: rgba(var(--fg-accent-color-rgb), 0.45);
    box-shadow:
      var(--s-s),
      0 3px 16px rgba(var(--fg-accent-color-rgb), 0.13);
  }
}

.card-image-container {
  position: relative;
  min-height: 200px;
  gap: 20px;
  width: 100%;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 12px 14px;
  box-sizing: border-box;
  border-radius: var(--r-l) var(--r-l) 0 0;
  overflow: hidden;

  .card-image {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
}

@keyframes card-enter {
  from {
    opacity: 0;
    transform: translateY(16px) scale(0.985);
  }
}

@media (prefers-reduced-motion: no-preference) {
  .travel-card {
    animation: card-enter 440ms cubic-bezier(0.22, 1, 0.36, 1) 200ms backwards;
  }

  @for $i from 1 through 5 {
    .travel-card-wrapper:nth-child(#{$i}) .travel-card {
      animation-delay: ($i - 1) * 40ms;
    }
  }
}

@media (prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine) {
  .travel-card-wrapper:hover .card-image :deep(.image) {
    transform: scale(1.06);
  }
}

.card-no-image {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding-right: 8%;
  background: radial-gradient(circle at 50% 40%, var(--bg-secondary-color) 0%, var(--bg-tertiary-color) 100%);
  color: var(--fg-secondary-color);
  font-size: 56px;
  opacity: 0.25;
}

.image-overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(0deg, #090e19eb, #090e1999 32%, transparent 80%);
  pointer-events: none;
  z-index: 1;
}

.card-header-row {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
  width: 100%;
  min-height: 32px;
}

.header-badges {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.active-trip-badge {
  position: relative;
  overflow: hidden;
  display: inline-flex;
  min-width: 0;
  max-width: 100%;
  min-height: 32px;
  white-space: nowrap;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  background-color: var(--fg-accent-color);
  color: var(--fg-inverted-color);
  border-radius: var(--r-full);
  font-size: 0.8rem;
  font-weight: 600;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.25);

  span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  @media (prefers-reduced-motion: no-preference) {
    &::after {
      content: '';
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: linear-gradient(110deg, transparent 30%, #ffffff38, transparent 70%);
      animation: badge-glint $glow-interval linear infinite;
    }
  }

  .badge-icon {
    font-size: 0.95rem;
    flex-shrink: 0;
  }
}

.card-visibility {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  font-size: 1.05rem;
  background: rgba(15, 15, 20, 0.55);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: var(--r-full);
  color: rgba(255, 255, 255, 0.92);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
  cursor: default;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease,
    color 0.2s ease;

  &:hover {
    background: rgba(25, 25, 35, 0.75);
    border-color: rgba(255, 255, 255, 0.3);
    color: #ffffff;
  }
}

.trip-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 11px;
  border-radius: var(--r-full);
  background: #101520bf;
  color: white;
  font-size: 0.8rem;
  font-weight: 500;
  svg {
    font-size: 1rem;
  }
  &.completed svg {
    color: #80edbc;
  }
  &.planned svg {
    color: #ffda84;
  }
}
.cover-caption {
  position: relative;
  z-index: 2;
  color: white;
  padding: 0 2px 3px;
  text-shadow: 0 1px 5px #0009;
}
.trip-dates,
.trip-route,
.trip-budget {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 0.85rem;
  svg {
    flex-shrink: 0;
    font-size: 1.05rem;
  }
}
.trip-dates {
  margin-top: 5px;
}
.trip-route {
  font-weight: 550;
  svg {
    color: var(--fg-accent-color);
  }
  span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
.trip-budget {
  font-weight: 600;
  svg {
    color: var(--fg-secondary-color);
  }
}
.card-title {
  position: relative;
  font-family: var(--font-accent);
  font-size: 1.4rem;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.01em;
  color: #ffffff;
  margin: 0;
  z-index: 2;
  word-break: break-word;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.65);
}

.card-actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  z-index: 3;
  opacity: 0;
  transform: translateX(6px);
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);

  @media (hover: hover) and (pointer: fine) {
    .travel-card-wrapper:hover &,
    .travel-card-wrapper.more-menu-open & {
      opacity: 1;
      transform: translateX(0);
    }
  }

  @media (hover: none), (pointer: coarse) {
    opacity: 1;
    transform: translateX(0);
  }

  &:focus-within {
    opacity: 1;
    transform: none;
  }

  .action-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    background: rgba(15, 15, 20, 0.55);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border: 1px solid rgba(255, 255, 255, 0.18);
    color: rgba(255, 255, 255, 0.92);
    border-radius: var(--r-full);
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.25);
    transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);

    @include hover {
      & {
        background: rgba(40, 40, 55, 0.85);
        border-color: rgba(255, 255, 255, 0.35);
        color: #ffffff;
      }
    }
  }
}

.card-content {
  min-width: 0;
  padding: 14px 16px 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
}

.card-description {
  color: var(--fg-secondary-color);
  font-size: 0.9rem;
  line-height: 1.5;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  overflow-wrap: anywhere;
}

.card-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: space-between;
  align-items: center;
  margin-top: auto;
  padding-top: 9px;
  border-top: 1px dashed var(--border-secondary-color);
}

.card-participants {
  display: flex;
  align-items: center;
  gap: 6px;

  .participants-list {
    display: flex;
    flex-wrap: wrap;
    padding-left: 8px;
  }

  .participant-wrapper {
    margin-left: -8px;
    transition: transform 0.2s ease;

    @include hover {
      & {
        transform: translateY(-4px);
        z-index: 10;
      }
    }
  }

  .participant-avatar {
    margin-left: -8px;

    &:first-child {
      margin-left: 0;
    }
  }

  .no-participants {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.85rem;
    color: var(--fg-tertiary-color);

    .iconify {
      font-size: 1.2rem;
    }
  }
}

.card-footer-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.divider {
  width: 1px;
  height: 16px;
  background-color: var(--border-secondary-color);
}
</style>
