<script setup lang="ts">
import type { ContentReport } from '@injurka/trip-contract/admin'
import right from '@iconify-icons/mdi/chevron-right'
import { Icon } from '@iconify/vue'
import { date, num } from '~/01.shared/lib/format'
import { KitEmptyState, KitMeter } from '~/02.kit'
import { publicationFacts, publicationStatus, publicationTitle, visitors } from '~/03.domain/author'

defineProps<{ report: ContentReport, trips: boolean, unavailable?: boolean }>()
defineEmits<{ select: [id: string] }>()
</script>

<template>
  <section class="card sheet">
    <div class="heading">
      <h2>{{ trips ? 'Поездки' : 'Посты' }} · {{ num(report.count) }}</h2>
      <small v-if="!unavailable">По просмотрам за период</small>
    </div>
    <KitEmptyState v-if="!report.items.length">
      {{ report.count ? 'На этой странице нет записей' : trips ? 'У автора пока нет поездок' : 'У автора пока нет постов' }}
    </KitEmptyState>
    <div v-else class="table-wrap">
      <table data-table-id="publications" class="records stats">
        <thead>
          <tr>
            <th>{{ trips ? 'Поездка' : 'Пост' }}</th>
            <th v-if="!unavailable">
              Просмотры
            </th>
            <th v-if="!unavailable">
              Посетители
            </th>
            <th v-if="!unavailable">
              Последний просмотр, UTC
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in report.items" :key="item.id">
            <td>
              <button type="button" class="link title" @click="$emit('select', item.id)">
                {{ publicationTitle(item) }} <Icon :icon="right" />
              </button>
              <small>{{ publicationStatus(item) }}</small>
              <small>{{ publicationFacts(item).join(' · ') }}</small>
            </td>
            <td v-if="!unavailable" data-label="Просмотры">
              <strong>{{ num(item.views) }}</strong>
              <KitMeter :label="publicationTitle(item)" :value="item.views" :max="report.totals.views" />
            </td>
            <td v-if="!unavailable" data-label="Посетители">
              {{ num(visitors(item)) }}
              <small>Аккаунты {{ num(item.users) }} · Гости {{ num(item.guests) }}</small>
            </td>
            <td v-if="!unavailable" data-label="Последний просмотр, UTC">
              {{ item.lastSeen ? date(item.lastSeen) : '—' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.title { min-height: 28px; text-align: left; justify-content: flex-start; font-weight: 610; font-size: 15px; }
.title svg { flex: none; }
td:first-child { width: 48%; white-space: normal; overflow-wrap: anywhere; }
.meter { margin-top: 6px; }
@container (max-width: 860px) {
  th, td { white-space: normal; }
}
@media (max-width: 700px) {
  td:first-child { width: auto; }
}
</style>
