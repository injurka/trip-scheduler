<script setup lang="ts">
import { Icon } from '@iconify/vue'
import { useLocalStorage, useMediaQuery, useResizeObserver } from '@vueuse/core'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitViewSwitcher } from '~/components/01.kit/kit-view-switcher'
import { NavigationBack } from '~/components/02.shared/navigation-back'
import { PageContent } from '~/components/02.shared/page-content'
import { usePostStore } from '~/components/05.modules/post/store/post.store'
import PostFilters from '~/components/05.modules/post/ui/feed/post-filters.vue'
import PostCard from '../card/post-card.vue'

const router = useRouter()
const store = usePostStore()
const confirm = useConfirm()
const { mdAndUp } = useDisplay()
const viewMode = useLocalStorage('trip-scheduler:post-feed:view', 'gallery')
const canShowGallery = useMediaQuery('(min-width: 1024px)')

const { posts } = storeToRefs(store)
const viewModes = [
  { id: 'gallery', label: 'Галерея', icon: 'mdi:view-dashboard-outline' },
  { id: 'list', label: 'Лента', icon: 'mdi:view-list-outline' },
]
const cards = ref<HTMLElement[]>([])
// Small grid tracks let the next card take the first free column in feed order.
const trackHeight = 4
const trackSize = `${trackHeight}px`

const showGallery = computed(() => canShowGallery.value && viewMode.value === 'gallery')

function handleCardClick(id: string) {
  router.push(store.getPostById(id)?.status === 'draft' ? AppRoutePaths.Post.Edit(id) : AppRoutePaths.Post.Details(id))
}
function handleToggleLike(id: string) {
  store.toggleLike(id)
}
function handleCreate() {
  router.push(AppRoutePaths.Post.Create)
}
function handleToggleSave(id: string) {
  store.toggleSave(id)
}
function handleEdit(id: string) {
  router.push(AppRoutePaths.Post.Edit(id))
}
async function handleDelete(id: string) {
  const isConfirmed = await confirm({
    title: 'Вы уверены, что хотите удалить этот пост?',
    description: 'Пост и вся его медиатека будут удалены. Это действие необратимо.',
    type: 'danger',
    confirmText: 'Да, удалить',
  })

  if (isConfirmed) {
    await store.deletePost(id)
  }
}

if (viewMode.value !== 'list' && viewMode.value !== 'gallery')
  viewMode.value = 'gallery'

useResizeObserver(() => showGallery.value ? cards.value : [], (entries) => {
  for (const entry of entries) {
    const height = entry.borderBoxSize[0].blockSize
    const rows = Math.ceil(height / trackHeight)

    if (entry.target instanceof HTMLElement)
      entry.target.style.setProperty('--card-rows', String(rows))
  }
}, { box: 'border-box' })

onMounted(() => {
  store.fetchPosts(true)
})
</script>

<template>
  <PageContent :class="{ 'gallery-view': showGallery }">
    <NavigationBack />

    <div class="page-header">
      <div class="header-info">
        <h1>Истории и маршруты</h1>
        <p>Вдохновляйтесь путешествиями и делитесь своими историями.</p>
      </div>
      <KitBtn
        icon="mdi:plus"
        size="sm"
        variant="solid"
        aria-label="Создать пост"
        @click="handleCreate"
      >
        <template v-if="mdAndUp">
          Создать
        </template>
      </KitBtn>
    </div>

    <PostFilters>
      <KitViewSwitcher
        v-if="canShowGallery"
        v-model="viewMode"
        :items="viewModes"
        class="view-switcher"
        role="group"
        aria-label="Вид публикаций"
      />
    </PostFilters>

    <div class="feed-container">
      <TransitionGroup name="list">
        <div
          v-for="post in posts"
          :key="post.id"
          ref="cards"
          class="feed-item"
        >
          <PostCard
            :gallery="showGallery"
            :post="post"
            @click-card="handleCardClick"
            @toggle-like="handleToggleLike"
            @toggle-save="handleToggleSave"
            @edit="handleEdit"
            @delete="handleDelete"
          />
        </div>
      </TransitionGroup>

      <div v-if="posts.length === 0 && !store.isLoading" class="empty-feed">
        <div v-if="store.filters.tab === 'saved'" class="empty-content">
          <Icon icon="mdi:bookmark-outline" width="48" height="48" />
          <p>У вас пока нет сохраненных постов.</p>
        </div>
        <div v-else class="empty-content">
          <Icon icon="mdi:magnify-remove-outline" width="48" height="48" />
          <p>Ничего не найдено.</p>
          <KitBtn variant="tonal" @click="store.setSearch('')">
            Сбросить поиск
          </KitBtn>
        </div>
      </div>

      <div v-if="posts.length > 0 && !store.nextCursor" class="load-more">
        <p>Вы посмотрели все актуальное!</p>
      </div>
    </div>
  </PageContent>
</template>

<style scoped lang="scss">
.content-wrapper {
  width: 100%;
  max-width: 800px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.page-header {
  flex-direction: row;
  margin: 0;
}

.header-info {
  min-width: 0;
}

.feed-container {
  width: 100%;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: 24px;
  position: relative;
}

.view-switcher {
  flex-shrink: 0;
  height: 40px;
  border-radius: var(--r-m);
}

.gallery-view {
  max-width: min(1640px, 96%);

  .feed-container {
    --columns: 2;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    grid-auto-rows: v-bind(trackSize);
    gap: 0 20px;

    @media (min-width: 1280px) {
      --columns: 3;
    }
  }

  .feed-item {
    grid-row-end: span var(--card-rows, 150);
    padding-bottom: 20px;

    &:nth-child(3n + 1) {
      --fallback-ratio: 0.8;
    }

    &:nth-child(3n + 2) {
      --fallback-ratio: 1.4;
    }
  }

  .list-leave-active {
    width: calc((100% + 20px) / var(--columns) - 20px);
  }

  .empty-feed,
  .load-more {
    grid-row-end: span 30;
  }
}

.empty-feed,
.load-more {
  grid-column: 1 / -1;
}

.empty-feed {
  display: flex;
  justify-content: center;
  padding: 40px 0;

  .empty-content {
    display: flex;
    flex-direction: column;
    align-items: center;
    color: var(--fg-tertiary-color);
    gap: 8px;
  }
}

.load-more {
  text-align: center;
  padding: 32px 0;
  color: var(--fg-secondary-color);
  font-size: 0.9rem;
}

.list-move,
.list-enter-active,
.list-leave-active {
  transition: all 0.3s ease;
}

.list-enter-from,
.list-leave-to {
  opacity: 0;
  transform: translateY(20px);
}

.list-leave-active {
  position: absolute;
  width: 100%;
}
</style>
