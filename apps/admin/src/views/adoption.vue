<script setup lang="ts">
import type { Adoption } from '@injurka/trip-contract/admin'
import type { EventFilter } from '../queries'
import { computed, ref } from 'vue'
import { num, pct } from '../format'

const props = defineProps<{ report: Adoption }>()
defineEmits<{ journal: [EventFilter] }>()
const actions: Record<string, string> = {
  'user.signUp': 'Запрос кода регистрации',
  'user.verifyEmail': 'Подтверждение регистрации',
  'user.signIn': 'Вход по паролю',
  'trip.list': 'Запрос списка поездок',
  'trip.getByShareSlug': 'Запрос поездки по ссылке',
  'trip.create': 'Создание поездки',
  'trip.update': 'Изменение поездки',
  'trip.addParticipant': 'Добавление участника',
  'trip.getOrCreateShareSlug': 'Получение ссылки на поездку',
  'tripSection.create': 'Создание раздела',
  'tripSection.update': 'Обновление раздела',
  'day.create': 'Добавление дня',
  'activity.create': 'Добавление активности',
  'activity.reschedule': 'Перенос активности',
  'aiTrip.proposeConcept': 'Идея поездки с ИИ',
  'aiTrip.generate': 'Запуск генерации поездки',
  'trip.generateWeather': 'Генерация прогноза',
  'day.generateNote': 'Генерация заметки',
  '/api/obsidian': 'Запрос при импорте Obsidian',
  '/api/upload': 'Загрузка файла',
  '/api/upload/multipart/complete': 'Завершение загрузки по частям',
  '/api/llm/booking/generate': 'Распознавание бронирования',
  '/api/llm/finances/generate': 'Распознавание расходов',
  '/api/llm/checklist/match': 'Поиск по чек-листу',
  'memory.create': 'Добавление воспоминания',
  'memory.generate': 'Генерация воспоминаний',
  'comment.create': 'Отправка комментария',
  'post.create': 'Создание публикации',
  'post.toggleSave': 'Изменение избранного',
  'post.toggleLike': 'Изменение отметки «Нравится»',
  'tracking.ingestBatch': 'Синхронизация трека',
}
const all = ref(false)
const rows = computed(() => props.report.actions
  .filter(row => all.value || actions[row.operation])
  .sort((a, b) => b.users + b.guests - a.users - a.guests || b.hits - a.hits))
</script>

<template>
  <section class="card sheet">
    <h2>Возвраты после первого просмотра за период</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>День возврата</th><th>Аккаунты</th><th>Гости</th><th>Все ID</th></tr></thead>
        <tbody>
          <tr v-for="r in report.returns" :key="r.day">
            <td>День {{ r.day }}</td>
            <td>{{ pct(r.returnedUsers, r.eligibleUsers) }} <small v-if="r.eligibleUsers">{{ num(r.returnedUsers) }} из {{ num(r.eligibleUsers) }}</small></td>
            <td>{{ pct(r.returnedGuests, r.eligibleGuests) }} <small v-if="r.eligibleGuests">{{ num(r.returnedGuests) }} из {{ num(r.eligibleGuests) }}</small></td>
            <td><strong>{{ pct(r.returnedUsers + r.returnedGuests, r.eligibleUsers + r.eligibleGuests) }}</strong></td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="caption">
      Учитываем просмотр точно в указанный день по UTC. В расчёт входят только ID, для которых этот день уже закончился. Прочерк означает, что данных пока недостаточно.
    </p>
  </section>
  <section class="card sheet">
    <div class="heading">
      <h2>Действия в Trip Scheduler</h2>
      <label class="auto"><input v-model="all" type="checkbox"> Все операции API</label>
    </div>
    <div v-if="rows.length" class="table-wrap">
      <table>
        <thead><tr><th>Действие</th><th>Аккаунты</th><th>Гости</th><th>Успешные вызовы</th><th>Ошибки</th><th>Доля успеха</th></tr></thead>
        <tbody>
          <tr v-for="row in rows" :key="row.operation">
            <td>
              <button class="link" @click="$emit('journal', { operation: row.operation })">
                {{ actions[row.operation] || row.operation }}
              </button>
              <small v-if="actions[row.operation]">{{ row.operation }}</small>
            </td>
            <td>{{ num(row.users) }}</td><td>{{ num(row.guests) }}</td>
            <td>{{ num(row.hits) }}</td>
            <td>
              <button v-if="row.errors" class="link danger" @click="$emit('journal', { operation: row.operation, errors: true })">
                {{ num(row.errors) }}
              </button>
              <span v-else>0</span>
            </td>
            <td>{{ pct(row.hits, row.hits + row.errors) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="empty">
      За этот период действий нет
    </p>
  </section>
  <p class="note">
    Аккаунты и гости считаются по уникальным ID успешных вызовов. На момент входа по паролю посетитель ещё гость. Одно действие может вызвать несколько запросов.
  </p>
</template>
