<script setup lang="ts">
import type { ContentQuery, ContentReport } from '@injurka/trip-contract/admin'
import type { SessionFilter } from '~/03.domain/telemetry/queries'
import { computed } from 'vue'
import { date, num } from '~/01.shared/lib/format'
import { KitCopy, KitDisclosure, KitEmptyState, KitSegments, Pagination } from '~/02.kit'
import { publicationFacts, publicationStatus, publicationTitle, visitors } from '~/03.domain/author'
import { useViewOption } from '~/03.domain/preferences/view-options'
import Publications from '~/04.features/author/publications.vue'
import Ranking from '~/04.features/author/ranking.vue'
import Viewers from '~/04.features/author/viewers.vue'

const props = defineProps<{ report: ContentReport, query: ContentQuery, unavailable?: boolean }>()
defineEmits<{ change: [patch: Partial<ContentQuery>], open: [filter: SessionFilter] }>()
const totals = computed(() => props.report.totals)
const selected = computed(() => props.report.selected)
const popularity = computed(() => props.report.popularity)
const audienceTitle = computed(() => {
  if (props.query.tab === 'profile')
    return 'Кто заходил в профиль'
  return props.query.tab === 'trips' ? 'Кто открывал поездку' : 'Кто открывал пост'
})
const title = computed(() => {
  if (selected.value)
    return publicationTitle(selected.value)
  return { profile: 'Просмотры профиля', posts: 'Посты автора', trips: 'Поездки автора' }[props.query.tab]
})
const rankOptions = [
  { value: 'views', label: 'По открытиям' },
  { value: 'visitors', label: 'По посетителям' },
] as const
const by = useViewOption<typeof rankOptions[number]['value']>('rank', 'views', rankOptions.map(item => item.value))
</script>

<template>
  <KitEmptyState v-if="!report.owner">
    Аккаунт больше недоступен
  </KitEmptyState>
  <KitEmptyState v-else-if="query.id && !selected">
    У этого автора нет такого материала. Возможно, он был удалён.
  </KitEmptyState>
  <template v-else>
    <section class="card summary">
      <div class="heading">
        <div>
          <div class="author">
            {{ report.owner.name || 'Аккаунт' }} · {{ report.owner.id.slice(0, 8) }}
            <KitCopy :value="report.owner.id" label="Копировать ID автора" />
          </div>
          <h2>{{ title }}</h2>
          <small v-if="selected">{{ publicationStatus(selected) }} · {{ publicationFacts(selected).join(' · ') }}</small>
        </div>
        <small v-if="!unavailable && totals.lastSeen">Последний просмотр · {{ date(totals.lastSeen) }} UTC</small>
      </div>
      <dl v-if="!unavailable">
        <div>
          <dt>Просмотры</dt>
          <dd>{{ num(totals.views) }}</dd>
        </div>
        <div>
          <dt>Уникальные посетители</dt>
          <dd>{{ num(visitors(totals)) }}</dd>
        </div>
        <div>
          <dt>Аккаунты</dt>
          <dd>{{ num(totals.users) }}</dd>
        </div>
        <div>
          <dt>Гостевые ID</dt>
          <dd>{{ num(totals.guests) }}</dd>
        </div>
      </dl>
    </section>
    <div v-if="popularity && !unavailable" class="popularity report-enter">
      <div class="heading">
        <h2>Что открывают в поездке</h2>
        <KitSegments v-model="by" label="Рейтинг поездки" :options="rankOptions" />
      </div>
      <p class="note">
        Охват дня показывает, сколько посетителей с открытием поездки открыли и этот день. Прямые переходы без просмотра поездки учитываются только в исходных числах.
      </p>
      <div class="split">
        <Ranking title="Разделы" :items="popularity.sections" :by="by" />
        <Ranking
          title="Дни маршрута" :items="by === 'visitors' && popularity.daysByVisitors ? popularity.daysByVisitors : popularity.days"
          :by="by" days :audience="visitors(totals)" :limited="popularity.moreDays"
        />
      </div>
    </div>
    <Viewers
      v-if="!unavailable && (query.tab === 'profile' || selected)" :owner-id="report.owner.id"
      :title="audienceTitle" :items="report.viewers" @open="$emit('open', $event)"
    />
    <Publications v-else-if="query.tab !== 'profile' && !selected" :unavailable="unavailable" :trips="query.tab === 'trips'" :report="report" @select="$emit('change', { id: $event })" />
    <Pagination
      v-if="!unavailable || (query.tab !== 'profile' && !selected)"
      :page="query.page" :more="report.more"
      @previous="$emit('change', { page: query.page - 1 })" @next="$emit('change', { page: query.page + 1 })"
    />
    <p v-if="!unavailable && !totals.views" class="note">
      За выбранный период и для этой аудитории нет записанных просмотров. Версии приложения без привязки к объекту здесь не учитываются.
    </p>
    <KitDisclosure label="Как считаются просмотры">
      <div class="note">
        <p>Период ограничивает просмотры. Один аккаунт или гостевой ID учитывается один раз, даже при открытии разных материалов. После входа или смены браузера один человек может учитываться повторно.</p>
        <p>«Без автора» исключает только действия из аккаунта автора. Его гостевые просмотры неотличимы от остальных. Список включает только открытия, полученные от приложения.</p>
        <p v-if="query.tab !== 'profile'">
          Состав, реакции и доступность показаны на текущий момент. Названия закрытых поездок и неопубликованных постов скрыты.
        </p>
        <p v-if="popularity">
          Открытия поездки, разделов и дней считаются отдельно. Переход на другой день увеличивает число открытий плана дня. В закрытой поездке показаны номера дней без дат и заголовков.
        </p>
      </div>
    </KitDisclosure>
  </template>
</template>

<style scoped>
.summary { background-image: radial-gradient(ellipse 60% 160% at 100% 0, var(--accent-soft), transparent); }
.summary .heading { align-items: flex-start; }
.heading > div { min-width: 0; overflow-wrap: anywhere; }
.author { display: flex; align-items: center; gap: 5px; font-size: 13px; color: var(--link); margin-top: -6px; }
.summary h2 { font-size: 21px; margin-bottom: 5px; }
dl { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; padding-top: 15px; border-top: 1px solid var(--line); }
dt { color: var(--muted); font-size: 13px; }
dd { font-size: clamp(20px, 2vw, 28px); letter-spacing: -.03em; overflow-wrap: anywhere; }
.popularity .split { align-items: start; }
.note p + p { margin-top: 5px; }
@media (max-width: 700px) {
  dl { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  dl > div { display: flex; flex-direction: column; justify-content: space-between; }
  dt { font-size: 12px; }
  .summary h2 { font-size: 18px; }
  .popularity .segments { width: 100%; }
}
</style>
