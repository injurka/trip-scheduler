<script setup lang="ts">
import { KitSkeleton } from '~/components/01.kit/kit-skeleton'

interface Props {
  readonly?: boolean
}

defineProps<Props>()
</script>

<template>
  <div class="finances-skeleton" aria-hidden="true">
    <div v-if="!readonly" class="finance-actions">
      <KitSkeleton width="var(--finance-skeleton-action-width, 160px)" height="44px" border-radius="var(--r-s)" />
      <KitSkeleton width="var(--finance-skeleton-action-width, 110px)" height="44px" border-radius="var(--r-s)" />
      <KitSkeleton
        width="var(--finance-skeleton-action-width, 116px)"
        height="44px"
        border-radius="var(--r-s)"
        class="settings"
      />
    </div>

    <div class="filters">
      <div class="filters-meta">
        <KitSkeleton
          width="var(--finance-skeleton-filter-width, 294px)"
          height="var(--finance-skeleton-status-height, 38px)"
          border-radius="var(--r-full)"
        />
        <KitSkeleton
          width="var(--finance-skeleton-filter-width, 124px)"
          height="var(--finance-skeleton-period-height, 32px)"
          border-radius="var(--r-full)"
        />
      </div>
      <div class="categories">
        <KitSkeleton
          v-for="(width, index) in [122, 102, 82, 112, 80, 90, 75, 96]"
          :key="index"
          :width="width"
          height="32px"
          border-radius="var(--r-full)"
        />
      </div>
    </div>

    <div class="dashboard">
      <div class="dashboard-header">
        <div class="title-group">
          <KitSkeleton width="94px" height="22px" />
          <KitSkeleton width="140px" height="18px" />
        </div>
        <KitSkeleton
          width="220px"
          height="34px"
          border-radius="var(--r-xs)"
          class="view-switcher"
        />
      </div>
      <div class="summary">
        <div v-for="i in 2" :key="i" class="summary-card">
          <KitSkeleton width="80px" height="14px" />
          <KitSkeleton width="100px" height="22px" />
        </div>
      </div>
      <div class="breakdown">
        <div class="chart" />
        <div class="legend">
          <div v-for="(width, index) in [100, 144, 82, 116]" :key="index" class="legend-row">
            <KitSkeleton width="14px" height="14px" border-radius="50%" />
            <KitSkeleton :width="width" height="14px" />
            <KitSkeleton width="65px" height="16px" class="amount" />
          </div>
        </div>
      </div>
    </div>

    <div class="transactions">
      <div class="transactions-header">
        <KitSkeleton width="110px" height="22px" />
        <KitSkeleton width="var(--finance-skeleton-search-width, 300px)" height="38px" border-radius="var(--r-s)" />
      </div>
      <KitSkeleton width="96px" height="16px" />
      <div v-for="i in 2" :key="i" class="legend-row">
        <KitSkeleton width="32px" height="32px" border-radius="var(--r-s)" />
        <KitSkeleton width="min(42%, 200px)" height="16px" />
        <KitSkeleton width="72px" height="16px" class="amount" />
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.finances-skeleton,
.filters,
.dashboard,
.legend,
.transactions,
.title-group {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.finances-skeleton {
  gap: 1.5rem;
}

.finance-actions,
.filters-meta,
.categories,
.dashboard-header,
.transactions-header,
.breakdown,
.legend-row {
  display: flex;
  align-items: center;
}

.finance-actions {
  gap: 8px;
}

.settings,
.amount {
  margin-left: auto;
}

.filters {
  gap: 0.75rem;
}

.filters-meta,
.dashboard-header,
.transactions-header {
  justify-content: space-between;
  gap: 0.75rem;
}

.categories {
  gap: 6px;
  overflow: hidden;

  > * {
    flex-shrink: 0;
  }
}

.dashboard {
  gap: 1.25rem;
  padding: 1.25rem;
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-primary-color);
  border-radius: var(--r-m);
}

.title-group {
  gap: 8px;

  > * {
    max-width: 100%;
  }
}

.summary {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

.summary-card,
.legend-row {
  padding: 0.85rem 1rem;
  background: var(--bg-primary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-s);
}

.summary-card {
  display: grid;
  gap: 8px;

  > * {
    max-width: 100%;
  }
}

.breakdown {
  gap: 1.5rem;
}

.chart {
  width: 180px;
  aspect-ratio: 1;
  flex-shrink: 0;
  border: 24px solid color-mix(in srgb, var(--fg-primary-color) 10%, transparent);
  border-radius: 50%;
}

.transactions {
  gap: 12px;
}

.legend {
  flex: 1;
  gap: 6px;
}

.legend-row {
  gap: 8px;
  min-width: 0;
}

@include media-down(sm) {
  .finance-actions {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) 44px;
    gap: 6px;

    --finance-skeleton-action-width: 100%;
  }

  .filters-meta {
    flex-direction: column;
    align-items: stretch;
    gap: 0.65rem;

    --finance-skeleton-filter-width: 100%;
    --finance-skeleton-status-height: 44px;
    --finance-skeleton-period-height: 36px;
  }

  .view-switcher {
    max-width: 48%;
  }

  .transactions-header {
    flex-direction: column;
    align-items: flex-start;
    --finance-skeleton-search-width: 100%;
  }

  .breakdown {
    flex-direction: column;
    align-items: stretch;
  }

  .chart {
    align-self: center;
  }
}
</style>
