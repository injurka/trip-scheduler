<script setup lang="ts">
import type { Adoption } from '@injurka/trip-contract/admin'
import { num, pct } from '~/01.shared/lib/format'
import ScrollTable from './scroll-table.vue'

defineProps<{ returns: Adoption['returns'] }>()
</script>

<template>
  <section class="card sheet">
    <h2>Возвраты после первого просмотра за период</h2>
    <ScrollTable label="Возвраты внутри периода">
      <table data-table-id="returns">
        <thead><tr><th>День возврата</th><th>Аккаунты</th><th>Гости</th><th>Все ID</th></tr></thead>
        <tbody>
          <tr v-for="r in returns" :key="r.day">
            <td>День {{ r.day }}</td>
            <td>{{ pct(r.returnedUsers, r.eligibleUsers) }} <small v-if="r.eligibleUsers">{{ num(r.returnedUsers) }} из {{ num(r.eligibleUsers) }}</small></td>
            <td>{{ pct(r.returnedGuests, r.eligibleGuests) }} <small v-if="r.eligibleGuests">{{ num(r.returnedGuests) }} из {{ num(r.eligibleGuests) }}</small></td>
            <td><strong>{{ pct(r.returnedUsers + r.returnedGuests, r.eligibleUsers + r.eligibleGuests) }}</strong></td>
          </tr>
        </tbody>
      </table>
    </ScrollTable>
    <p class="caption">
      Учитываем просмотр точно в указанный день по UTC. В расчёт входят только ID, для которых этот день уже закончился. Прочерк означает, что данных пока недостаточно.
    </p>
  </section>
</template>

<style scoped>
.caption { margin: 10px 20px 20px; }
@media (max-width: 520px) {
  td, th { padding-inline: 8px; white-space: normal; }
  .caption { margin: 10px 15px 15px; font-size: 12px; }
}
</style>
