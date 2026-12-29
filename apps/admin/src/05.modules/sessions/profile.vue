<script setup lang="ts">
import type { Actor, VisitorProfile } from '@injurka/trip-contract/admin'
import type { EventFilter } from '~/03.domain/telemetry'
import type { SessionFilter } from '~/03.domain/telemetry/queries'
import { computed, defineAsyncComponent } from 'vue'
import { date, num, size } from '~/01.shared/lib/format'
import { KitButton, KitDisclosure, KitSparkline, Tiles } from '~/02.kit'
import { label } from '~/03.domain/telemetry'
import VisitorHeading from '~/04.features/visitors/visitor-heading.vue'

const props = defineProps<{ actor: Actor, profile: VisitorProfile }>()
const emit = defineEmits<{ journal: [filter: EventFilter], sessions: [filter: SessionFilter], tab: [tab: 'trips' | 'posts'] }>()
const Geography = defineAsyncComponent(() => import('./geography.vue'))
const summary = computed(() => props.profile.summary)
const tiles = computed(() => {
  const { activeDays, views, requests, errors, sessions } = summary.value
  return [
    { title: 'Активных дней', value: num(activeDays), detail: `Сессии · ${num(sessions)}` },
    { title: 'Просмотры', value: num(views), color: 'blue', detail: 'Открытия экранов' },
    { title: 'Запросы', value: num(requests), color: 'plum', detail: 'HTTP и tRPC' },
    { title: 'Ошибки', value: num(errors), color: 'sand', detail: 'Клиент и сервер' },
  ]
})
const dates = computed(() => props.profile.activity.slice().reverse())
</script>

<template>
  <section class="card visitor-profile">
    <VisitorHeading :actor="actor" :visitor="summary">
      <KitButton @click="emit('journal', { actor })">
        Журнал посетителя
      </KitButton>
    </VisitorHeading>
    <div v-if="profile.latestSessionId || profile.latestFailure" class="facts">
      <button v-if="profile.latestSessionId" class="link" @click="emit('sessions', { actor, sessionId: profile.latestSessionId })">
        Последняя сессия
      </button>
      <button v-if="profile.latestFailure" class="link" @click="profile.latestFailure.sessionId ? emit('sessions', { actor, sessionId: profile.latestFailure.sessionId, focus: profile.latestFailure.id }) : emit('journal', { actor, errors: true })">
        Последний сбой · {{ date(profile.latestFailure.occurredAt ?? profile.latestFailure.createdAt) }}
      </button>
    </div>
    <p>Первое событие в хранилище {{ date(profile.first) }} UTC · Последнее {{ date(profile.last) }} UTC</p>
    <p v-if="profile.registeredAt">
      Регистрация {{ profile.registeredAt.slice(0, 10) }}
    </p>
    <div v-if="profile.account" class="facts">
      <button class="link" @click="emit('tab', 'trips')">
        Поездки <b>{{ num(profile.account.trips) }}</b>
      </button>
      <button v-if="profile.account.posts !== undefined" class="link" @click="emit('tab', 'posts')">
        Посты <b>{{ num(profile.account.posts) }}</b>
      </button>
      <span>Активности <b>{{ num(profile.account.activities) }}</b></span>
      <span>Другие участники <b>{{ num(profile.account.participants) }}</b></span>
      <span>Хранилище <b>{{ size(profile.account.storageBytes) }}</b></span>
      <span>Запросы ИИ за период <b>{{ num(profile.account.aiRequests) }}</b></span>
      <span>Токены <b>{{ num(profile.account.tokens) }}</b></span>
    </div>
    <div v-for="snapshot in profile.sync" :key="snapshot.deviceId" class="entry">
      <span>Устройство {{ snapshot.deviceId.slice(0, 8) }} · Синхронизация {{ snapshot.lastSyncAt ? `${date(snapshot.lastSyncAt)} UTC` : 'неизвестна' }}</span>
      <span v-if="snapshot.queueSize !== null">Очередь GPS · <b :class="{ danger: snapshot.queueSize }">{{ num(snapshot.queueSize) }}</b> на {{ date(snapshot.observedAt) }} UTC</span>
    </div>
    <KitDisclosure v-if="profile.links.length" label="Связанные входы">
      <p>Связь подтверждает успешный вход в конкретной гостевой сессии. Guest ID задаётся клиентом.</p>
      <div v-for="link in profile.links" :key="link.time + link.sessionId" class="entry">
        <small>{{ date(link.time) }} UTC</small>
        <button class="link" @click="emit('sessions', { actor: link.actor })">
          {{ link.actor.kind === 'guest' ? 'Гость' : 'Аккаунт' }} · {{ link.actor.id }}
        </button>
        <button class="link" @click="emit('sessions', { actor: actor.kind === 'guest' ? actor : link.actor, sessionId: link.sessionId })">
          Сессия входа
        </button>
      </div>
    </KitDisclosure>
  </section>
  <Tiles :items="tiles" />
  <Geography v-if="profile.geography?.history.length" :key="actor.kind + actor.id" :geography="profile.geography" />
  <div class="split">
    <section class="card">
      <div class="heading">
        <h2>Активность по дням</h2><small>UTC · дни с событиями</small>
      </div>
      <div v-if="dates.length === 1" class="single-day">
        <b>{{ dates[0].day }}</b>
        <span>События <b>{{ num(dates[0].events) }}</b></span>
        <span>Просмотры <b>{{ num(dates[0].views) }}</b></span>
        <span>Ошибки <b :class="{ danger: dates[0].errors }">{{ num(dates[0].errors) }}</b></span>
      </div>
      <KitSparkline v-else class="trend" :values="dates.map(row => row.events)" label="События по дням" />
      <KitDisclosure v-if="dates.length > 1" label="Показатели по дням">
        <div class="table-wrap">
          <table data-table-id="activity" aria-label="Активность посетителя">
            <thead><tr><th>Дата</th><th>События</th><th>Просмотры</th><th>Ошибки</th></tr></thead>
            <tbody>
              <tr v-for="row in profile.activity" :key="row.day">
                <td>{{ row.day }}</td><td>{{ num(row.events) }}</td><td>{{ num(row.views) }}</td><td>{{ num(row.errors) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </KitDisclosure>
    </section>
    <section class="card">
      <h2>Среда и ошибки</h2>
      <p v-if="!profile.devices.length">
        Данные об устройстве не получены.
      </p>
      <div v-for="(device, i) in profile.devices" :key="i" class="entry">
        <b>{{ [label(device.platform), device.os, device.browser, device.release].filter(Boolean).join(' · ') }}</b>
        <small>{{ date(device.last) }}</small>
      </div>
      <button v-for="item in profile.failures" :key="item.operation + item.code" class="link entry" @click="emit('journal', { actor, errors: true, operation: item.operation, code: item.code })">
        {{ label(item.operation) }} · {{ item.code || 'Ошибка' }} <b class="danger">{{ item.hits }}</b>
      </button>
    </section>
  </div>
</template>

<style scoped>
.visitor-profile { container-type: inline-size; }
.single-day { display: grid; grid-template-columns: repeat(3, auto); gap: 6px; padding: 10px 0; border-top: 1px solid var(--line); font-size: 13px; }
.single-day > b { color: var(--link); grid-column: 1 / -1; }
.facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(105px, 1fr)); margin-block: 18px 4px; gap: 14px; color: var(--muted); font-size: 13px; }
.facts > * { display: flex; flex-direction: column; align-items: start; justify-content: space-between; gap: 2px; overflow-wrap: anywhere; }
.facts button b { color: var(--link); }
.facts b { display: block; color: var(--ink); font-size: 18px; }
.entry { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; justify-content: space-between; width: 100%; padding: 9px 0; border-top: 1px solid var(--line); font-size: 13px; overflow-wrap: anywhere; }
.trend { color: var(--accent); height: 58px; margin-block: 10px; }
.table-wrap { max-height: 260px; }
h2 { margin-bottom: 6px; }
@container (max-width: 850px) {
  .facts { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 520px) {
  .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .single-day { font-size: 12px; }
  .single-day span b { display: block; }
}
</style>
