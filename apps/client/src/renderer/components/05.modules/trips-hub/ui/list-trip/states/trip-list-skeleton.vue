<script setup lang="ts">
import { useLastCounts } from '~/shared/composables/use-last-counts'
import TripCardSkeleton from '../trip-card/card-skeleton.vue'

const { getCount } = useLastCounts()

const count = computed(() => Math.min(getCount('trip-list', 4), 8))
</script>

<template>
  <TripCardSkeleton v-for="i in count" :key="i" />
</template>
