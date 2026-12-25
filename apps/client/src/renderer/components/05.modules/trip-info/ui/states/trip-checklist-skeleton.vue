<script setup lang="ts">
import { KitSkeleton } from '~/components/01.kit/kit-skeleton'

interface Props {
  readonly?: boolean
}

defineProps<Props>()
</script>

<template>
  <div class="checklist-skeleton" aria-hidden="true">
    <div class="tabs">
      <div class="tab-strip">
        <KitSkeleton
          v-for="i in 2"
          :key="i"
          height="38px"
          border-radius="var(--r-s)"
        />
      </div>
      <KitSkeleton
        v-if="!readonly"
        width="40px"
        height="40px"
        border-radius="var(--r-s)"
      />
    </div>
    <div class="mobile-tab-label">
      <KitSkeleton width="90px" height="16px" />
    </div>

    <div class="actions">
      <KitSkeleton height="36px" border-radius="var(--r-s)" class="search" />
      <KitSkeleton
        v-for="(width, index) in (readonly ? [124, 66] : [124, 90, 66, 138])"
        :key="index"
        :width="`var(--checklist-skeleton-action-width, ${width}px)`"
        height="36px"
        border-radius="var(--r-s)"
        class="control"
      />
    </div>

    <div class="progress">
      <KitSkeleton height="14px" border-radius="var(--r-full)" />
      <KitSkeleton width="30px" height="14px" />
    </div>

    <div v-for="group in 2" :key="group" class="group">
      <div class="group-header">
        <KitSkeleton width="28px" height="28px" border-radius="var(--r-s)" />
        <KitSkeleton :width="group === 1 ? 144 : 110" height="18px" class="group-title" />
        <KitSkeleton width="36px" height="14px" />
        <KitSkeleton width="22px" height="22px" />
      </div>
      <div class="tasks">
        <div v-for="(width, index) in ['58%', '46%', '65%']" :key="index" class="task">
          <KitSkeleton width="20px" height="20px" border-radius="var(--r-xs)" />
          <KitSkeleton :width="width" height="16px" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.checklist-skeleton {
  display: grid;
  min-width: 0;
  gap: 12px;
}

.tabs,
.tab-strip,
.actions,
.progress,
.group-header,
.task {
  display: flex;
  align-items: center;
}

.tabs {
  gap: 8px;
  margin-bottom: 12px;
}

.tab-strip {
  flex: 1;
  min-width: 0;
  gap: 4px;
  padding: 3px;
  border: 1px solid var(--border-secondary-color);
  background: var(--bg-secondary-color);
  border-radius: var(--r-m);
}

.mobile-tab-label {
  display: none;
}

.actions {
  min-width: 0;
  gap: 6px;
}

.search {
  flex: 1;
  min-width: 0;
  margin-right: 2px;
}

.control {
  flex-shrink: 1;
}

.progress {
  gap: 12px;
  margin: 4px 0;
}

.progress > :last-child {
  flex-shrink: 0;
}

.group {
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
}

.group-header {
  min-height: 52px;
  gap: 12px;
  padding: 8px 12px;
  background: var(--bg-tertiary-color);
  border-radius: var(--r-m);
}

.group-title {
  margin-right: auto;
}

.tasks {
  padding: 4px 12px 8px;
}

.task {
  gap: 12px;
  min-height: 40px;

  & + & {
    border-top: 1px solid var(--border-secondary-color);
  }
}

@include media-down(sm) {
  .mobile-tab-label {
    display: grid;
    place-items: center;
    margin-bottom: 8px;
  }

  .actions {
    --checklist-skeleton-action-width: 36px;
  }

  .control {
    flex-shrink: 0;
  }
}
</style>
