<script setup lang="ts">
import type { DeepReadonly } from 'vue'
import type { Trip } from '~/shared/types/models/trip'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { KitAnimatedTooltip } from '~/components/01.kit/kit-animated-tooltip'
import { KitAvatar } from '~/components/01.kit/kit-avatar'
import { KitImage } from '~/components/01.kit/kit-image'
import { AppRoutePaths } from '~/shared/constants/routes'

interface Props {
  trip: DeepReadonly<Trip>
}

const props = defineProps<Props>()

const router = useRouter()

const route = computed(() => [...(props.trip.cityRefs ?? [])]
  .sort((a, b) => a.position - b.position)
  .map(place => place.name)
  .join(' → '))
const formattedDates = computed(() => {
  const start = new Date(props.trip.startDate)
  const end = new Date(props.trip.endDate)
  const formatter = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long' })

  if (start.getFullYear() === end.getFullYear()) {
    return `${formatter.format(start)} – ${formatter.format(end)} ${start.getFullYear()}`
  }

  return `${formatter.format(start)} ${start.getFullYear()} – ${formatter.format(end)} ${end.getFullYear()}`
})
const statusInfo = computed(() => {
  switch (props.trip.status) {
    case 'completed':
      return { text: 'Завершено', class: 'completed', icon: 'mdi:check-circle-outline' }
    case 'planned':
      return { text: 'Запланировано', class: 'planned', icon: 'mdi:calendar-check-outline' }
    default:
      return { text: 'Черновик', class: 'draft', icon: 'mdi:pencil-circle-outline' }
  }
})
const formattedBudget = computed(() => {
  if (!props.trip.budget || !props.trip.currency)
    return null

  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: props.trip.currency,
    minimumFractionDigits: 0,
  }).format(props.trip.budget)
})

function goTo() {
  router.push(AppRoutePaths.Trip.Info(props.trip.id))
}
function navigateToProfile(userId: string) {
  router.push(AppRoutePaths.User.Profile(userId))
}
</script>

<template>
  <div class="travel-card-wrapper">
    <div class="travel-card" @click="goTo">
      <div class="card-image-container">
        <KitImage
          v-if="trip.imageUrl"
          :src="trip.imageUrl"
          :alt="trip.title"
          smooth-loading
          class="card-image"
        />
        <div v-else class="card-no-image">
          <Icon icon="mdi:map-legend" />
        </div>
        <div class="image-overlay" />
        <div class="trip-status" :class="statusInfo.class">
          <Icon :icon="statusInfo.icon" />
          {{ statusInfo.text }}
        </div>
        <div class="cover-caption">
          <h3 class="card-title">
            {{ trip.title }}
          </h3>
          <div class="trip-dates">
            <Icon icon="mdi:calendar-month-outline" />
            {{ formattedDates }}
          </div>
        </div>
      </div>

      <div class="card-content">
        <div v-if="route" class="trip-route" :data-kit-tooltip="route">
          <Icon icon="mdi:map-marker-path" />
          <span>{{ route }}</span>
        </div>
        <div v-if="trip.descriptionShort" class="card-description" :data-kit-tooltip="trip.descriptionShort">
          {{ trip.descriptionShort }}
        </div>
        <div class="card-footer">
          <div class="card-participants">
            <div v-if="trip.participants?.length" class="participants-list">
              <KitAnimatedTooltip
                v-for="participant in trip.participants"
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
            </div>
            <div v-else class="no-participants">
              <Icon icon="mdi:account-outline" />
              <span>Нет участников</span>
            </div>
          </div>
          <span v-if="formattedBudget" class="trip-budget">
            <Icon icon="mdi:wallet-outline" />
            {{ formattedBudget }}
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.travel-card-wrapper {
  min-width: 0;
  border-radius: var(--r-xl);
  transition: all 0.3s ease-in-out;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.travel-card {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  background-color: var(--bg-secondary-color);
  border-radius: var(--r-l);
  box-shadow: var(--s-xs);
  cursor: pointer;
  transition:
    transform 0.3s ease,
    box-shadow 0.3s ease;
  border: 1px solid var(--border-secondary-color);

  @include hover {
    & {
      box-shadow: var(--s-m);
      border-color: var(--border-primary-color);
      transform: translateY(-4px);
    }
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

.trip-status {
  position: relative;
  z-index: 2;
  align-self: flex-start;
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

  .participants-list {
    flex-wrap: wrap;
    display: flex;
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

  .no-participants {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.85rem;
    color: var(--fg-tertiary-color);
  }
}
</style>
