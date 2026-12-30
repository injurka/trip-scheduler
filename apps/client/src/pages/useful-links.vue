<script setup lang="ts">
import { NavigationBack } from '~/components/02.shared/navigation-back'
import { PageContent } from '~/components/02.shared/page-content'
import { UsefulLinks } from '~/components/05.modules/useful-links'
</script>

<template>
  <PageContent>
    <NavigationBack />
    <UsefulLinks />
  </PageContent>
</template>

<style scoped lang="scss">
.content-wrapper {
  max-width: 1200px;
  padding-inline: clamp(1rem, 3vw, 2rem);
}
</style>
