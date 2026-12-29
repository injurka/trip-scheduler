<script setup lang="ts">
import type { FunnelsReport } from '@injurka/trip-contract/admin'
import { num, pct } from '~/01.shared/lib/format'
import { KitDisclosure, KitMeter } from '~/02.kit'

defineProps<{ results: NonNullable<FunnelsReport['outcomes']> }>()
const rows = [
  { key: 'publication', title: 'Пост опубликован', start: 'Создано постов' },
  { key: 'generation', title: 'Поездка создана с ИИ', start: 'Запущено задач' },
] as const
</script>

<template>
  <section class="card">
    <h2>Подтверждённые результаты</h2>
    <article v-for="row in rows" :key="row.key">
      <b>{{ row.title }}</b>
      <strong>{{ pct(results[row.key].completed, results[row.key].tracked) }}</strong>
      <template v-if="results[row.key].tracked">
        <KitMeter :label="row.title" :value="results[row.key].completed" :max="results[row.key].tracked" />
        <small>Завершено {{ num(results[row.key].completed) }} из {{ num(results[row.key].tracked) }} отслеженных</small>
      </template>
      <small v-else>Нет связанных данных за период</small>
      <small v-if="results[row.key].starts > results[row.key].tracked">
        {{ row.start }} · {{ num(results[row.key].starts) }}. Без привязки · {{ num(results[row.key].starts - results[row.key].tracked) }}
      </small>
    </article>
    <KitDisclosure label="Что считается результатом">
      <p class="note">
        Для поста проверяем подтверждённую публикацию того же материала. Для генерации ждём завершения импорта той же задачи.
        Оба шага должны попасть в период. Считаем объекты, каждый один раз. Запуски без идентификатора связи исключаем.
      </p>
    </KitDisclosure>
  </section>
</template>

<style scoped>
article { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 5px 12px; align-items: center; padding-block: 12px; }
article + article { border-top: 1px solid var(--line); }
.meter, small { grid-column: 1 / -1; }
strong { color: var(--link); font-size: 19px; }
</style>
