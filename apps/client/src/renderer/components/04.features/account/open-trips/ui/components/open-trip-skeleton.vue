<script setup lang="ts">
import { KitSkeleton } from '~/components/01.kit/kit-skeleton'
</script>

<template>
  <div class="travel-card-wrapper">
    <div class="travel-card">
      <div class="card-image-container">
        <KitSkeleton width="110px" height="32px" border-radius="16px" />
        <KitSkeleton width="70%" height="26px" />
        <KitSkeleton width="50%" height="16px" />
      </div>

      <div class="card-content">
        <KitSkeleton width="75%" height="20px" />
        <KitSkeleton width="100%" height="16px" />
        <KitSkeleton width="65%" height="16px" />

        <div class="card-footer">
          <div class="card-participants-skeleton">
            <KitSkeleton
              width="32px"
              height="32px"
              border-radius="50%"
              color="var(--bg-tertiary-color)"
            />
            <KitSkeleton
              width="32px"
              height="32px"
              border-radius="50%"
              class="avatar-overlap"
              color="var(--bg-tertiary-color)"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.travel-card-wrapper {
  padding: 0;
  border-radius: var(--r-xl);
  height: 100%;
  display: flex;
  flex-direction: column;
}

.travel-card {
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  background-color: var(--bg-secondary-color);
  border-radius: var(--r-l);
  box-shadow: var(--s-xs);
  overflow: hidden;
  border: 1px solid var(--border-secondary-color);
}

.card-image-container {
  position: relative;
  height: 200px;
  width: 100%;
  padding: 12px 14px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 8px;
  background-color: var(--bg-tertiary-color);

  > :first-child {
    margin-bottom: auto;
  }
}

.card-content {
  padding: 14px 16px 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex-grow: 1;
}

.card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 9px;
  border-top: 1px solid var(--border-secondary-color);
}

.card-participants-skeleton {
  display: flex;
  align-items: center;

  .avatar-overlap {
    margin-left: -8px;
  }
}
</style>
