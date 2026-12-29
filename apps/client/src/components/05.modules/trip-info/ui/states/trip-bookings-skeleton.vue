<script setup lang="ts">
import { KitSkeleton } from '~/components/01.kit/kit-skeleton'
</script>

<template>
  <div class="bookings-skeleton" aria-hidden="true">
    <div class="booking-summary">
      <KitSkeleton width="42px" height="42px" border-radius="var(--r-s)" />
      <div class="booking-details">
        <KitSkeleton width="55%" height="14px" />
        <KitSkeleton width="90%" height="16px" />
      </div>
      <KitSkeleton width="20px" height="20px" />
    </div>
    <div class="booking-tabs">
      <KitSkeleton
        v-for="i in 4"
        :key="i"
        height="40px"
        border-radius="var(--r-m)"
      />
    </div>
    <div v-for="i in 3" :key="i" class="booking-day">
      <div class="booking-date">
        <KitSkeleton width="30px" height="30px" border-radius="50%" />
        <KitSkeleton width="45%" height="16px" />
      </div>
      <div class="booking-entry">
        <KitSkeleton height="auto" border-radius="50%" class="booking-marker" />
        <div class="booking-details">
          <KitSkeleton width="52%" height="13px" />
          <div class="booking-card">
            <KitSkeleton width="70%" height="18px" />
            <KitSkeleton width="95%" height="1px" />
            <KitSkeleton width="86%" height="24px" />
            <KitSkeleton width="58%" height="14px" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.bookings-skeleton,
.booking-day,
.booking-details,
.booking-card {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}

.bookings-skeleton {
  width: 100%;
}

.booking-summary,
.booking-date,
.booking-card {
  padding: 14px;
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
  background: var(--bg-primary-color);
}

.booking-summary,
.booking-date {
  display: flex;
  align-items: center;
  gap: 12px;
}

.booking-details {
  flex: 1;
  gap: 8px;
}

.booking-tabs {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
}

.booking-date {
  padding: 10px 12px;
  background: var(--bg-secondary-color);
}

.booking-entry {
  display: grid;
  grid-template-columns: 2.5rem minmax(0, 1fr);
  gap: 1rem;

  @include media-down(sm) {
    grid-template-columns: 1.75rem minmax(0, 1fr);
    gap: 0.65rem;
  }
}

.booking-marker {
  aspect-ratio: 1;
  align-self: start;
}
</style>
