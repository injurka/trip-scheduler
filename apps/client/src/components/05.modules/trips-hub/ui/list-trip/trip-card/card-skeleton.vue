<script setup lang="ts">
import { KitSkeleton } from '~/components/01.kit/kit-skeleton'
</script>

<template>
  <div class="travel-card-wrapper" aria-hidden="true">
    <div class="travel-card">
      <div class="card-image-container">
        <KitSkeleton width="108px" height="32px" border-radius="16px" />
        <KitSkeleton width="70%" height="26px" class="title" />
        <KitSkeleton width="55%" height="16px" />
      </div>
      <div class="card-content">
        <KitSkeleton width="70%" height="20px" color="var(--bg-tertiary-color)" />
        <KitSkeleton height="16px" color="var(--bg-tertiary-color)" />
        <KitSkeleton width="82%" height="16px" color="var(--bg-tertiary-color)" />
        <div class="card-footer">
          <KitSkeleton
            width="32px"
            height="32px"
            border-radius="50%"
            color="var(--bg-tertiary-color)"
          />
          <KitSkeleton width="84px" height="18px" color="var(--bg-tertiary-color)" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.travel-card-wrapper {
  padding: 8px;
}
.travel-card {
  display: flex;
  flex-direction: column;
  background: var(--bg-secondary-color);
  border-radius: var(--r-l);
  overflow: hidden;
  border: 1px solid var(--border-secondary-color);
}
.card-image-container,
.card-content {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card-image-container {
  min-height: 200px;
  padding: 12px 14px 16px;
  background: var(--bg-tertiary-color);
}
.title {
  margin-top: auto;
}
.card-content {
  flex: 1;
  min-width: 0;
  padding: 14px 16px 10px;
}
.card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: auto;
  padding-top: 9px;
  border-top: 1px dashed var(--border-secondary-color);
}
</style>
