import type { User } from '~/shared/types/models/user'
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { useRequest, useRequestStatus } from '~/plugins/request'
import { useContentView } from '~/shared/services/telemetry/content'

enum EProfileViewKeys {
  FETCH_PROFILE = 'profile-view:fetch-profile',
}

function useProfileView() {
  const route = useRoute()
  const userProfile = ref<User | null>(null)
  const isLoading = useRequestStatus([EProfileViewKeys.FETCH_PROFILE])

  useContentView('user-profile', () => userProfile.value?.id === route.params.id ? userProfile.value?.id : undefined)

  async function fetchUserProfile(userId: string) {
    userProfile.value = null
    await useRequest({
      key: EProfileViewKeys.FETCH_PROFILE,
      fn: db => db.user.getById(userId),
      onSuccess: (data) => {
        if (route.params.id === userId)
          userProfile.value = data
      },
    })
  }

  async function init(userId: string) {
    if (!userId)
      return

    await Promise.all([
      fetchUserProfile(userId),
    ])
  }

  return {
    userProfile,
    isLoading,
    init,
  }
}

export { useProfileView }
