<script setup lang="ts">
import type { ReleasesReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import { date, num, pct } from '~/01.shared/lib/format'
import { KitButton } from '~/02.kit'

defineProps<{ releases: ReleasesReport['releases'] }>()
defineEmits<{ journal: [EventFilter] }>()
</script>

<template>
  <section class="card sheet">
    <h2>Стабильность релизов</h2>
    <div class="table-wrap">
      <table class="records stats">
        <thead>
          <tr><th>Релиз</th><th>Посетители</th><th>Сессии</th><th>С ошибками</th><th>Ошибки</th><th>Сеть</th><th>Последнее событие, UTC</th></tr>
        </thead>
        <tbody>
          <tr v-for="row in releases" :key="row.release">
            <td>
              <KitButton variant="ghost" :aria-label="`Журнал релиза ${row.release}`" @click="$emit('journal', { release: row.release })">
                {{ row.release }}
              </KitButton>
            </td>
            <td data-label="Посетители">
              {{ num(row.visitors) }}
            </td>
            <td data-label="Сессии">
              {{ num(row.sessions) }}
            </td>
            <td data-label="С ошибками">
              {{ pct(row.failedSessions, row.sessions) }}
              <small>Сессий · {{ num(row.failedSessions) }}</small>
            </td>
            <td data-label="Ошибки">
              <KitButton
                variant="ghost" :disabled="!row.errors" :aria-label="`Ошибки релиза ${row.release} · ${row.errors}`"
                @click="$emit('journal', { release: row.release, errors: true })"
              >
                <b :class="{ danger: row.errors }">{{ num(row.errors) }}</b>
              </KitButton>
            </td>
            <td data-label="Сеть">
              {{ num(row.networkErrors) }}
            </td>
            <td data-label="Последнее событие, UTC">
              {{ date(row.lastSeen) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
td button { padding: 0 6px; color: var(--accent); }
</style>
