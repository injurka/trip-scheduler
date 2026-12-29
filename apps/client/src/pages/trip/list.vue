<script setup lang="ts">
import { NavigationBack } from '~/components/02.shared/navigation-back/index'
import { PageContent } from '~/components/02.shared/page-content'
import { TripsHub } from '~/components/05.modules/trips-hub'

const hasFetchError = ref(false)
</script>

<template>
  <PageContent
    :waves="!hasFetchError"
    :class="{ 'has-error': hasFetchError }"
  >
    <NavigationBack />
    <TripsHub @update:has-error="hasFetchError = $event" />
  </PageContent>
</template>

<style lang="scss" scoped>
.content-wrapper {
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  margin: 0 auto;

  &.has-error {
    background: transparent;
  }
}
</style>
