<script setup lang="ts">
import type { TrackQualityIssue } from '@limiteddissolve/track-processing'
import type { EnrichedIssueItem, QualityProposal } from '../lib/track-review-items'
import { computed } from 'vue'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDisclosure } from '~/components/01.kit/kit-disclosure'
import { formatMeters, timeRange } from '../lib/track-review-items'
import MetroRouteCredit from './metro-route-credit.vue'

interface Props {
  item: EnrichedIssueItem
  timeZone?: string
  busy: boolean
  canPreview: boolean
  canRemove: boolean
  canRemoveJourney: boolean
  canAnalyze: boolean
  canUseAi: (item: EnrichedIssueItem) => boolean
}
const props = defineProps<Props>()
const emit = defineEmits<{
  preview: [proposals: QualityProposal[]]
  remove: [item: EnrichedIssueItem]
  analyze: [item: EnrichedIssueItem]
  seek: [issue: TrackQualityIssue]
}>()
const journey = computed(() => props.item.legs ? props.item.metro?.journey : undefined)
const sources = computed(() => [...new Set(journey.value?.legs.map(l => l.route.source))])
const proposals = computed(() => journey.value?.legs.map(({ issue, route }) => ({ issue, metroRoute: route })) ?? [])
const hasChoiceConflict = computed(() => props.item.legs?.some(leg =>
  leg.suggestion?.metroRouteKey && leg.suggestion.metroRouteKey !== leg.metro?.continuationKey))
const hasUnconfirmedLeg = computed(() => props.item.legs?.some(leg =>
  leg.suggestion && !leg.suggestion.metroRouteKey))

function confirmationLabel(item: EnrichedIssueItem) {
  const confirmation = item.metro?.arrivalConfirmation

  return confirmation ? `После паузы GPS уточнил позицию через ${Math.ceil(confirmation.delayMs / 1000)} с. Точность ±${Math.round(confirmation.accuracyM)} м.` : ''
}

function previewJourney() {
  if (props.busy || hasChoiceConflict.value || !props.canPreview || props.item.recordingNow || props.item.resolved || !journey.value)
    return

  emit('preview', proposals.value)
}
</script>

<template>
  <div v-if="journey" class="metro-journey">
    <strong>{{ journey.legs[0].route.lines[0] }} · {{ journey.stations[0] }} → {{ journey.stations.at(-1) }}</strong>
    <span>≈ {{ formatMeters(journey.distanceM) }} · {{ journey.stops }} пер. · Пауз GPS — {{ journey.legs.length }}</span>
    <span v-if="hasChoiceConflict">ИИ предложил другую линию. Проверьте варианты по участкам.</span>
    <span v-else-if="hasUnconfirmedLeg">ИИ не подтвердил часть пути. Сверьте линию на карте.</span>
    <KitBtn
      v-if="!item.recordingNow && !item.resolved && canPreview"
      size="sm"
      icon="mdi:map-search-outline"
      :disabled="busy || hasChoiceConflict"
      @click="previewJourney"
    >
      Посмотреть поездку на карте
    </KitBtn>
    <KitBtn
      v-else-if="item.resolved && canRemoveJourney"
      size="sm"
      variant="tonal"
      :disabled="busy"
      @click="emit('remove', item)"
    >
      Убрать расчёт всей поездки
    </KitBtn>
    <span class="route-credit">
      <span v-if="!sources.includes('stations')">По схеме линии ·</span>
      <span v-else-if="sources.length > 1">Часть пути по схеме линии ·</span>
      <MetroRouteCredit v-for="source in sources" :key="source" :source="source" />
    </span>
  </div>

  <div v-else class="metro-options">
    <span v-if="item.metro?.arrivalConfirmation">{{ confirmationLabel(item) }}</span>
    <div v-for="route in item.metro?.routes" :key="route.key" class="metro-option">
      <strong>{{ route.lines.join(' → ') }} · {{ route.stations[0] }} → {{ route.stations.at(-1) }}</strong>
      <span v-if="route.via">{{ route.lines.length > 1 ? 'Пересадка' : 'Через' }} · {{ route.via }}</span>
      <span>≈ {{ formatMeters(route.distanceM) }} · {{ route.stops }} пер. · <template v-if="route.source !== 'stations'">По схеме линии · </template><MetroRouteCredit :source="route.source" /></span>
      <KitBtn
        v-if="!item.recordingNow && !item.resolved && canPreview"
        size="sm"
        variant="tonal"
        icon="mdi:map-search-outline"
        :disabled="busy"
        @click="emit('preview', [{ issue: item.issue, metroRoute: route }])"
      >
        {{ item.suggestion?.metroRouteKey === route.key ? 'Посмотреть выбор ИИ' : 'Предпросмотр маршрута' }}
      </KitBtn>
      <KitBtn
        v-if="item.correction && canRemove"
        size="sm"
        variant="text"
        :disabled="busy"
        @click="emit('remove', item)"
      >
        Убрать расчётный путь
      </KitBtn>
    </div>
  </div>

  <KitDisclosure v-if="!item.recordingNow" compact :label="journey ? 'Участки и варианты' : 'Почему этот путь'">
    <div class="metro-details">
      <p v-if="!item.suggestion">
        {{ item.subtitle }}
      </p>
      <template v-if="item.legs">
        <div v-for="leg in item.legs" :key="leg.issue.startedAt" class="metro-leg">
          <KitBtn
            size="xs"
            variant="text"
            icon="mdi:crosshairs-gps"
            @click="emit('seek', leg.issue)"
          >
            {{ timeRange(leg.issue, timeZone) }}
          </KitBtn>
          <span v-if="leg.metro?.arrivalConfirmation">{{ confirmationLabel(leg) }}</span>
          <span v-if="leg.suggestion">{{ leg.suggestion.reason }}</span>
          <div v-for="route in leg.metro?.routes" :key="route.key" class="metro-option">
            <strong>{{ route.lines.join(' → ') }} · {{ route.stations[0] }} → {{ route.stations.at(-1) }}</strong>
            <span v-if="leg.metro?.continuationKey === route.key">Совпадает с соседним участком</span>
            <span>≈ {{ formatMeters(route.distanceM) }} · <template v-if="route.source !== 'stations'">По схеме линии · </template><MetroRouteCredit :source="route.source" /></span>
            <KitBtn
              v-if="canPreview && !leg.resolved"
              size="xs"
              variant="tonal"
              :disabled="busy"
              @click="emit('preview', [{ issue: leg.issue, metroRoute: route }])"
            >
              {{ leg.suggestion?.metroRouteKey === route.key ? 'Посмотреть выбор ИИ' : 'Посмотреть участок' }}
            </KitBtn>
            <KitBtn
              v-if="leg.correction && canRemove"
              size="xs"
              variant="text"
              :disabled="busy"
              @click="emit('remove', leg)"
            >
              Убрать участок
            </KitBtn>
          </div>
          <KitBtn
            v-if="canAnalyze && canUseAi(leg)"
            icon="mdi:sparkles"
            size="xs"
            variant="text"
            :disabled="busy"
            @click="emit('analyze', leg)"
          >
            Проверить с ИИ
          </KitBtn>
        </div>
      </template>
      <KitBtn
        v-else-if="canAnalyze && canUseAi(item)"
        size="xs"
        variant="outlined"
        :disabled="busy"
        icon="mdi:sparkles"
        @click="emit('analyze', item)"
      >
        Проверить с ИИ
      </KitBtn>
    </div>
  </KitDisclosure>
</template>

<style scoped lang="scss">
.metro-options,
.metro-option,
.metro-journey,
.metro-details,
.metro-leg {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--p-s);
  min-width: 0;
  overflow-wrap: anywhere;
  font-size: 0.8rem;
}
.metro-details {
  padding-block: var(--p-s);
}
.metro-leg + .metro-leg,
.metro-option + .metro-option {
  padding-top: var(--p-s);
  border-top: 1px solid var(--border-secondary-color);
}
span,
p {
  margin: 0;
  color: var(--fg-secondary-color);
}
.route-credit {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
  font-size: 0.72rem;
}
:deep(.kit-btn) {
  max-width: 100%;
  white-space: normal;
  min-height: 36px;
}
</style>
