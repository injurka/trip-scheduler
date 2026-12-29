<script setup lang="ts">
import { PageContent } from '~/components/02.shared/page-content'
import { QuotaView } from '~/components/05.modules/account/quota'
</script>

<template>
  <PageContent>
    <QuotaView />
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
