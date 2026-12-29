<script setup lang="ts">
import type { Overview, Period } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import type { Block } from '~/05.modules/overview/metrics'
import { computed } from 'vue'
import { KitButton, KitDisclosure, KitNotice } from '~/02.kit'
import AudienceSummary from '~/05.modules/overview/audience-summary.vue'
import { periodCaption } from '~/05.modules/overview/comparison'
import Details from '~/05.modules/overview/details.vue'
import Heatmap from '~/05.modules/overview/heatmap.vue'
import { overviewMetrics } from '~/05.modules/overview/metrics'
import OverviewOptions from '~/05.modules/overview/overview-options.vue'
import Platforms from '~/05.modules/overview/platforms.vue'
import Problems from '~/05.modules/overview/problems.vue'
import Trend from '~/05.modules/overview/trend.vue'
import UsageRanking from '~/05.modules/overview/usage-ranking.vue'

const props = defineProps<{ report: Overview, days: Period, customRange?: boolean }>()
const emit = defineEmits<{ journal: [EventFilter], visitors: [], directory: [], performance: [] }>()
const hidden = defineModel<string[]>('hidden', { required: true })
const info = computed(() => props.report.insights)
const hourly = computed(() => info.value
  ? info.value.start.slice(0, 10) === info.value.end.slice(0, 10)
  : props.days === 1)
const metrics = computed(() => overviewMetrics(props.report, hidden.value, hourly.value, !!props.customRange))
const visible = (key: Block) => !metrics.value.unavailable && !hidden.value.includes(key)
const problems = computed(() => info.value && visible('problems'))
const heatmap = computed(() => info.value && visible('heatmap'))
const empty = computed(() => !metrics.value.highlights.length && !metrics.value.audience.length && !metrics.value.details.length
  && !problems.value && !heatmap.value && !visible('trend') && !visible('platforms') && !visible('screens') && !visible('sections'))
const incomplete = computed(() => metrics.value.partial || metrics.value.partialComparison
  || metrics.value.audience.some(row => row.current === null || row.previous === null))
</script>

<template>
  <div class="overview-tools">
    <p v-if="info" class="note">
      {{ periodCaption(info.start, info.end) }} · Сравнение с {{ periodCaption(info.compareStart, info.compareEnd) }} · UTC
    </p>
    <OverviewOptions v-model:hidden="hidden" />
  </div>
  <KitNotice v-if="empty">
    Все доступные блоки скрыты.
    <template #action>
      <KitButton @click="hidden = []">
        Показать всё
      </KitButton>
    </template>
  </KitNotice>
  <template v-else>
    <KitNotice v-if="incomplete && !metrics.unavailable">
      Часть дат выходит за 90 дней хранения событий.
      <template v-if="metrics.partial">
        За выбранный период показаны только сохранившиеся события.
      </template>
      Сравниваем только полные данные. Для DAU, WAU и MAU с неполной историей ставим прочерк.
    </KitNotice>
    <AudienceSummary
      v-if="metrics.highlights.length" :items="metrics.highlights"
      @directory="emit('directory')" @visitors="emit('visitors')" @errors="emit('journal', { errors: true })" @performance="emit('performance')"
    />
    <div v-if="visible('trend') || problems" :class="{ 'split wide': visible('trend') && problems }">
      <Trend v-if="visible('trend')" :rows="report.trend" :hourly="hourly" />
      <Problems v-if="info && problems" :items="info.problems" @journal="emit('journal', $event)" />
    </div>
    <Details :metrics="metrics" />
    <div v-if="heatmap || visible('platforms')" :class="{ 'split wide': heatmap && visible('platforms') }">
      <Heatmap v-if="info && heatmap" :rows="info.heatmap" />
      <Platforms v-if="visible('platforms')" :platforms="report.platforms" :views="report.totals.views" />
    </div>
    <UsageRanking v-if="visible('screens') || visible('sections')" :usage="report.usage" :screens="visible('screens')" :sections="visible('sections')" @journal="emit('journal', $event)" />
    <KitDisclosure label="Как считаются показатели">
      <div class="explanations">
        <p>Посетители — уникальные аккаунты и гостевые ID с любым событием. Один человек может попасть в обе группы. Онлайн учитывает события за пять минут до конца периода, включая фоновые запросы.</p>
        <p>DAU, WAU и MAU учитывают только посетителей с просмотром за 1, 7 и 30 календарных дней по UTC. Каждый срок отсчитывается от конца соответствующего периода.</p>
        <p>Длительность сессии измеряем от первого до последнего события в периоде, включая паузы. У одного события она равна нулю.</p>
        <p>Ошибки включают клиент и сервер. Доля ошибок API считается от числа запросов API. Время p95 — порог, в который укладываются 95% замеров.</p>
        <p>Регистрации и новые поездки считаются по дате создания сохранившихся записей. Сравнение показывает изменение за период, при нулевой базе — абсолютную прибавку.</p>
      </div>
    </KitDisclosure>
  </template>
</template>

<style scoped>
.overview-tools { display: flex; align-items: center; gap: 5px 16px; flex-wrap: wrap; margin-block: -6px; }
.overview-tools .note { flex: 1; min-width: 0; }
.explanations { display: grid; gap: 8px; max-width: 86ch; padding-top: 6px; }
</style>
