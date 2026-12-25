<script setup lang="ts">
import { PageContent } from '~/components/02.shared/page-content'
import { ProfileView } from '~/components/05.modules/account/profile'
</script>

<template>
  <PageContent>
    <ProfileView />
  </PageContent>
</template>

<style lang="scss" scoped>
.content-wrapper {
  max-width: 1200px;
  width: 100%;
  margin: 0 auto;
  padding: 8px;
}
</style>
