<script setup lang="ts">
interface Props {
  overallDistanceFormatted: string
  overallDurationFormatted: string
  restFormatted: string
  activeDaysCount: number
  selectedDays: number
}

defineProps<Props>()
</script>

<template>
  <dl class="metrics-grid">
    <div><dt>Дистанция</dt><dd>{{ overallDistanceFormatted }}</dd></div>
    <div><dt>В движении</dt><dd>{{ overallDurationFormatted }}</dd></div>
    <div v-if="selectedDays === 1">
      <dt>В покое</dt><dd>{{ restFormatted }}</dd>
    </div>
    <div v-else data-kit-tooltip="Дни с подтверждённым движением">
      <dt>Дней в движении</dt><dd>{{ activeDaysCount }}</dd>
    </div>
  </dl>
</template>

<style scoped lang="scss">
.metrics-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-radius: var(--r-m);
  margin: 0;
  padding: 16px 0;
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  div {
    display: flex;
    flex-direction: column-reverse;
    gap: 4px;
    text-align: center;
    justify-content: flex-end;
    padding: 0 4px;
  }
  div + div {
    border-left: 1px solid var(--border-primary-color);
  }
  dt {
    font-size: 0.8rem;
    color: var(--fg-secondary-color);
  }
  dd {
    margin: 0;
    font-size: 1.28rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 520px) {
    dt {
      font-size: clamp(0.69rem, 3vw, 0.78rem);
    }
    dd {
      font-size: clamp(0.88rem, 3.8vw, 1.08rem);
    }
  }
}
</style>
