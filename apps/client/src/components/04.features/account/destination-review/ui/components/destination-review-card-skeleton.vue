<template>
  <div class="review-card-skeleton" aria-hidden="true">
    <div class="skeleton-metrics">
      <div v-for="i in 10" :key="i" class="skeleton-metric" />
    </div>
    <div class="skeleton-wreath" />
    <div class="skeleton-title" />
  </div>
</template>

<style scoped lang="scss">
.review-card-skeleton {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 12px;
  padding: 14px 16px 18px;
  min-height: 240px;
  border-radius: var(--r-l);
  background: var(--bg-tertiary-color);
  box-shadow: var(--s-m);

  @media (prefers-reduced-motion: no-preference) {
    animation: pulse 1.5s ease-in-out infinite;
  }
}

.skeleton-metrics {
  position: absolute;
  top: 14px;
  right: 16px;
  display: grid;
  grid-template-columns: repeat(2, 26px);
  gap: 4px;
}

.skeleton-metric,
.skeleton-wreath {
  border-radius: 50%;
  background: var(--border-secondary-color);
}

.skeleton-metric {
  height: 26px;
}

.skeleton-wreath {
  width: 46px;
  height: 46px;
}

.skeleton-title {
  height: 24px;
  width: 60%;
  border-radius: var(--r-s);
  background: var(--border-secondary-color);
}

@keyframes pulse {
  0%,
  100% {
    opacity: 0.5;
  }
  50% {
    opacity: 1;
  }
}
</style>
