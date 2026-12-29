<script setup lang="ts">
import type { ReleasesReport } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import compareIcon from '@iconify-icons/mdi/compare-horizontal'
import journal from '@iconify-icons/mdi/text-box-search-outline'
import { Icon } from '@iconify/vue'
import { computed } from 'vue'
import { date, num } from '~/01.shared/lib/format'
import { KitMeter, KitSelect, vTooltip } from '~/02.kit'
import { useViewOption } from '~/03.domain/preferences/view-options'
import { failedSessionLabel, failedSessionRate, newest } from '~/04.features/diagnostics/use-release-comparison'

const props = defineProps<{ releases: ReleasesReport['releases'], current: string, base?: string }>()
defineEmits<{ journal: [EventFilter], compare: [version: string] }>()

const sorts = [
  { value: 'latest', label: 'По последнему событию' },
  { value: 'version', label: 'По версии' },
  { value: 'sessions', label: 'По числу сессий' },
  { value: 'errors', label: 'По числу ошибок' },
  { value: 'rate', label: 'По доле сессий с ошибками' },
] as const
const sort = useViewOption<typeof sorts[number]['value']>('sort', 'latest', sorts.map(item => item.value))
const rows = computed(() => {
  const key = sort.value
  if (key === 'latest')
    return props.releases
  if (key === 'version')
    return [...props.releases].sort(newest)
  if (key === 'rate')
    return [...props.releases].sort((a, b) => (failedSessionRate(b) ?? -1) - (failedSessionRate(a) ?? -1))
  return [...props.releases].sort((a, b) => b[key] - a[key])
})
const maxSessions = computed(() => Math.max(...props.releases.map(row => row.sessions)))
</script>

<template>
  <section class="card sheet stability">
    <div class="heading">
      <h2 id="stability-title">
        Стабильность релизов <span>{{ releases.length }}</span>
      </h2>
      <KitSelect v-if="base" v-model="sort" label="Сортировка релизов" :options="sorts" compact />
    </div>
    <div class="table-wrap">
      <table data-table-id="stability" class="records" :class="{ single: !base }" aria-labelledby="stability-title">
        <thead>
          <tr>
            <th>Релиз</th>
            <th>Посетители</th>
            <th>Сессии</th>
            <th>С ошибками</th>
            <th>Ошибки</th>
            <th>Сбои сети</th>
            <th>Последнее событие, UTC</th>
            <th v-if="base" aria-label="Выбор для сравнения" />
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.release" :class="{ selected: row.release === current, baseline: row.release === base }">
            <td class="version">
              <button
                v-tooltip type="button" class="link" :aria-label="`Журнал релиза ${row.release}`"
                @click="$emit('journal', { release: row.release })"
              >
                {{ row.release }}
                <Icon :icon="journal" aria-hidden="true" />
              </button>
            </td>
            <td data-label="Посетители">
              {{ num(row.visitors) }}
            </td>
            <td data-label="Сессии" class="sessions">
              {{ num(row.sessions) }}
              <KitMeter v-if="maxSessions" :label="`Сессии ${row.release}`" :value="row.sessions" :max="maxSessions" :violet="row.release === base" />
            </td>
            <td data-label="С ошибками">
              <b :class="{ danger: row.failedSessions }">{{ failedSessionLabel(row) }}</b>
              <small v-if="row.sessions">{{ ` ${num(row.failedSessions)} из ${num(row.sessions)}` }}</small>
            </td>
            <td data-label="Ошибки">
              <button
                v-if="row.errors" v-tooltip class="link danger" type="button" :aria-label="`Ошибки релиза ${row.release} · ${row.errors}`"
                @click="$emit('journal', { release: row.release, errors: true })"
              >
                {{ num(row.errors) }}
              </button>
              <span v-else>0</span>
            </td>
            <td data-label="Сбои сети">
              {{ num(row.networkErrors) }}
            </td>
            <td data-label="Последнее событие, UTC" class="last">
              {{ date(row.lastSeen) }}
            </td>
            <td v-if="base" class="compare">
              <span v-if="row.release === current || row.release === base" class="role">
                {{ row.release === current ? 'Релиз' : 'База' }}
              </span>
              <button
                v-else v-tooltip type="button" class="link" :aria-label="`Сравнить ${current} с ${row.release}`"
                @click="$emit('compare', row.release)"
              >
                <Icon :icon="compareIcon" aria-hidden="true" />
                Сравнить
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p>
      До 50 версий по времени последнего события. События без версии исключены. Нажмите на версию или число ошибок, чтобы открыть журнал.
    </p>
  </section>
</template>

<style scoped>
.stability { container-type: inline-size; }
.stability .heading { gap: 10px; padding-block: 14px; }
h2 span { color: var(--muted); font-weight: 500; font-size: 14px; margin-left: 4px; }
.selected { --marker: var(--accent); }
.baseline { --marker: var(--blue); }
.version { width: 18%; white-space: normal; }
.version .link { max-width: 100%; color: var(--ink); overflow-wrap: anywhere; font-weight: 600; }
.version svg { color: var(--muted); font-size: 16px; }
.version .link:hover svg { color: var(--link); }
.sessions { width: 15%; }
.sessions .meter { height: 4px; margin: 5px 0 0 auto; max-width: 140px; background: var(--line); }
.link.danger { min-width: 32px; border-radius: 7px; background: color-mix(in srgb, var(--danger) 9%, transparent); padding-inline: 8px; }
.link.danger:hover { background: var(--bg-error-color); }
.compare { width: 12%; }
.compare .link { font-size: 12px; }
.compare svg { font-size: 17px; }
.role {
  display: inline-flex;
  align-items: center;
  font-weight: 540;
  font-size: 12px;
  padding: 5px 10px;
  border-radius: 7px;
  background: color-mix(in srgb, var(--marker) 11%, transparent);
}
.role::before { content: ''; width: 8px; height: 8px; border-radius: 50%; margin-right: 7px; background: var(--marker); }
p { padding: 13px 20px; font-size: 12px; border-top: 1px solid var(--line); }
@container (min-width: 750px) {
  .records td { padding-block: 10px; }
}
@container (750px < width <= 1060px) {
  .records td, .records th { padding-inline: 8px; }
  .records :is(td, th):first-child { padding-left: 18px; }
  .records :is(td, th):last-child { padding-right: 18px; }
  .version { width: 14%; }
}
@container (max-width: 880px) {
  th { white-space: normal; }
  .sessions { width: 12%; }
}
@container (max-width: 750px) {
  .records, .records tbody { display: block; white-space: normal; }
  .records thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .records tbody tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; align-items: start; padding: 12px 15px 15px; border-top: 1px solid var(--line); }
  .records tr td { padding: 0; border: 0; width: auto; min-width: 0; text-align: left; font-size: 13px; overflow-wrap: anywhere; }
  .records [data-label]::before { content: attr(data-label); display: block; color: var(--muted); font-size: 11px; margin-bottom: 3px; }
  .version { grid-area: 1 / 1 / 2 / 3; }
  .single .version { grid-column: 1 / -1; }
  .records tr .compare { grid-area: 1 / 3; align-self: center; text-align: right; }
  .sessions .meter { margin-left: 0; }
  .version .link { font-size: 14px; }
  .link.danger { min-height: 26px; }
  .last { white-space: normal; }
}
@container (max-width: 535px) {
  .stability .heading { padding: 15px; }
  .kit-select { width: 100%; }
  .records tr .last { grid-column: 1 / -1; color: var(--muted); font-size: 12px; }
  .records tr .last::before { display: inline; margin-right: 6px; }
  p { padding: 12px 15px; }
}
</style>
