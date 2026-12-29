<script setup lang="ts">
import { KitSkeleton } from '~/components/01.kit/kit-skeleton'

interface Props {
  readonly?: boolean
}

defineProps<Props>()
</script>

<template>
  <div class="notes-skeleton" role="status" aria-label="Загрузка заметок">
    <div class="sidebar-skeleton" aria-hidden="true">
      <KitSkeleton width="70px" height="16px" class="sidebar-title" />
      <KitSkeleton
        v-for="width in ['68%', '84%', '56%', '73%']"
        :key="width"
        :width="width"
        height="16px"
      />
    </div>
    <div class="library-skeleton" aria-hidden="true">
      <KitSkeleton width="min(88%, 360px)" height="36px" />
      <div class="toolbar">
        <div class="toolbar-controls">
          <KitSkeleton width="38px" height="38px" border-radius="var(--r-full)" />
          <KitSkeleton width="100%" height="46px" border-radius="var(--r-m)" />
        </div>
        <KitSkeleton
          v-if="!readonly"
          width="100px"
          height="46px"
          border-radius="var(--r-m)"
        />
      </div>
      <div class="file-grid">
        <div v-for="i in 6" :key="i" class="file">
          <KitSkeleton width="38px" height="38px" border-radius="var(--r-s)" />
          <div class="file-text">
            <KitSkeleton width="85%" height="14px" />
            <KitSkeleton width="45%" height="11px" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.notes-skeleton {
  display: flex;
  flex: 1;
  min-height: 0;
  width: 100%;
  overflow: hidden;
  background: var(--bg-primary-color);
}

.sidebar-skeleton {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 16px;
  width: clamp(250px, 23vw, 320px);
  padding: calc(17px + var(--notes-content-top, 0px)) 14px 0;
  border-right: 1px solid var(--border-secondary-color);
  background: var(--bg-secondary-color);

  .sidebar-title {
    margin-bottom: 12px;
  }
}

.library-skeleton {
  width: min(100%, 1160px);
  min-width: 0;
  margin-inline: auto;
  padding: clamp(24px, 5vw, 72px) clamp(16px, 4vw, 48px) 32px;
  padding-top: calc(clamp(24px, 5vw, 72px) + var(--notes-content-top, 0px));
}

.toolbar {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin: 20px 0 24px;
}

.toolbar-controls {
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr);
  align-items: center;
  flex: 1 1 280px;
  max-width: 436px;
  gap: 8px;
}

.file-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 234px), 1fr));
  gap: 12px;
}

.file {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 82px;
  padding: 12px;
  background: var(--bg-secondary-color);
  border: 1px solid var(--border-secondary-color);
  border-radius: var(--r-m);
}

.file-text {
  flex: 1;
  display: grid;
  gap: 8px;
}

@media (max-width: 768px) {
  .sidebar-skeleton {
    display: none;
  }
}

@media (max-width: 600px) {
  .library-skeleton {
    padding-top: 20px;
  }

  .file {
    min-height: 66px;
  }
}
</style>
