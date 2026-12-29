<script setup lang="ts">
import { PageContent } from '~/components/02.shared/page-content'
import { PostDetailsView } from '~/components/05.modules/post'
import { usePostDetails } from '~/components/05.modules/post/composables/use-post-details'
import PostDetailsSkeleton from '~/components/05.modules/post/ui/details/skeletons/post-details-skeleton.vue'
import PostTimelineSkeleton from '~/components/05.modules/post/ui/details/skeletons/post-timeline-skeleton.vue'

const { post, hasDetails, isLoadingDetails, isMapPinned } = usePostDetails()
</script>

<template>
  <PageContent :class="{ 'is-wide': isMapPinned }">
    <PostDetailsSkeleton v-if="!post" />

    <PostDetailsView v-else :post="post" @map-pinned-change="isMapPinned = $event">
      <template #timeline>
        <PostTimelineSkeleton v-if="isLoadingDetails && !hasDetails" />
      </template>
    </PostDetailsView>
  </PageContent>
</template>

<style scoped lang="scss">
.content-wrapper {
  width: 100%;
  padding: 0;
  transition: max-width 0.4s ease;

  &.is-wide {
    max-width: 2400px !important;
  }
}
</style>
