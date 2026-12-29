<script setup lang="ts">
import { PageContent } from '~/components/02.shared/page-content'
import { PostEditor } from '~/components/05.modules/post'

const isMapPinned = ref(false)
</script>

<template>
  <PageContent :class="{ 'is-wide': isMapPinned }">
    <PostEditor @map-pinned-change="isMapPinned = $event" />
  </PageContent>
</template>

<style scoped lang="scss">
.content-wrapper.is-wide {
  max-width: 2400px;
}
</style>
