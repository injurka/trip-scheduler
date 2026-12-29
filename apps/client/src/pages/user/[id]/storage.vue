<script setup lang="ts">
import { PageContent } from '~/components/02.shared/page-content'
import { StorageView } from '~/components/05.modules/account/storage'
</script>

<template>
  <PageContent>
    <StorageView />
  </PageContent>
</template>

<style lang="scss" scoped>
.content-wrapper {
  width: 100%;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  padding: 8px;
  padding-top: 32px;
}
</style>
