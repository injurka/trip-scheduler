import type { PostDetail } from '~/shared/types/models/post'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { AppRouteNames, AppRoutePaths } from '~/shared/constants/routes'
import { useContentView } from '~/shared/services/telemetry/content'
import { usePostStore } from '../store/post.store'

export function usePostDetails() {
  const route = useRoute()
  const router = useRouter()
  const store = usePostStore()
  const post = ref<PostDetail>()
  const isLoadingDetails = ref(false)
  const isMapPinned = ref(false)
  const hasDetails = computed(() => !!post.value?.stages)
  const requested = computed(() => route.name === AppRouteNames.PostDetails && typeof route.params.id === 'string' ? route.params.id : undefined)

  // A feed card, editor preview or cached skeleton is not a successful detail view.
  useContentView('post-details', () => !isLoadingDetails.value && post.value?.id === requested.value ? post.value?.id : undefined)

  watch(requested, async (id, _, cleanup) => {
    if (!id)
      return

    let active = true
    cleanup(() => {
      active = false
    })
    isMapPinned.value = false
    isLoadingDetails.value = true
    post.value = store.getPostById(id)
    const result = await store.fetchPostById(id)

    if (!active || requested.value !== id)
      return

    post.value = result
    isLoadingDetails.value = false

    if (!result)
      void router.replace(AppRoutePaths.Post.List)
  }, { immediate: true })

  return { post, hasDetails, isLoadingDetails, isMapPinned }
}
