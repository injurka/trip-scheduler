<script setup lang="ts">
import { NavigationBack } from '~/components/02.shared/navigation-back'
import { PageContent } from '~/components/02.shared/page-content'
import { ActivityTracking } from '~/components/05.modules/activity-tracking'
</script>

<template>
  <PageContent class="activity-tracking-page">
    <NavigationBack />
    <ActivityTracking />
  </PageContent>
</template>

<style scoped lang="scss">
.activity-tracking-page {
  max-width: 900px;
  margin: 0 auto;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: var(--p-m);
}
</style>
