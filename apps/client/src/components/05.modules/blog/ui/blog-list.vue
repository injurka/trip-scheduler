<script setup lang="ts">
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitSkeleton } from '~/components/01.kit/kit-skeleton'
import { AsyncStateWrapper } from '~/components/02.shared/async-state-wrapper'
import { AppRouteNames } from '~/shared/constants/routes'
import { useBlogStore } from '../store/blog.store'
import BlogCard from './blog-card.vue'

const storeBlog = useBlogStore()
const store = useAppStore(['auth'])
const router = useRouter()

const canCreate = computed(() => store.auth.user?.role === 'admin' || true)

onBeforeMount(() => {
  storeBlog.fetchList()
})
</script>

<template>
  <div class="blog-list-container">
    <div v-if="canCreate" class="admin-controls">
      <KitBtn icon="mdi:plus" @click="router.push({ name: AppRouteNames.BlogCreate })">
        Создать новость
      </KitBtn>
    </div>

    <AsyncStateWrapper
      :loading="storeBlog.isLoadingList && storeBlog.list.length === 0"
      :data="storeBlog.list.length > 0 ? storeBlog.list : null"
    >
      <template #loading>
        <div class="grid">
          <div v-for="i in 6" :key="i" class="skeleton-card">
            <KitSkeleton height="200px" border-radius="0" color="var(--bg-tertiary-color)" />
            <div class="skeleton-copy">
              <KitSkeleton width="35%" height="14px" color="var(--bg-tertiary-color)" />
              <KitSkeleton width="80%" height="26px" color="var(--bg-tertiary-color)" />
              <KitSkeleton height="16px" color="var(--bg-tertiary-color)" />
              <KitSkeleton width="65%" height="16px" color="var(--bg-tertiary-color)" />
            </div>
          </div>
        </div>
      </template>

      <template #success="{ data }">
        <div class="grid">
          <BlogCard
            v-for="post in data"
            :key="post.id"
            :post="post"
          />
        </div>
      </template>

      <template #empty>
        <div class="empty">
          <p>Новостей пока нет.</p>
        </div>
      </template>
    </AsyncStateWrapper>
  </div>
</template>

<style scoped lang="scss">
.blog-list-container {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.admin-controls {
  display: flex;
  justify-content: flex-end;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr));
  gap: 24px;
}

.skeleton-card {
  overflow: hidden;
  border: 1px solid var(--border-secondary-color);
  background: var(--bg-secondary-color);
  border-radius: var(--r-l);
}

.skeleton-copy {
  display: grid;
  gap: 12px;
  padding: 20px;
}

.empty {
  text-align: center;
  padding: 40px;
  color: var(--fg-secondary-color);
}
</style>
