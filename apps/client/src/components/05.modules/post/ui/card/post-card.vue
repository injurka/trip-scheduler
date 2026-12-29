<script setup lang="ts">
import type { KitDropdownItem } from '~/components/01.kit/kit-dropdown'
import type { PostDetail, PostMedia } from '~/shared/types/models/post'
import { Icon } from '@iconify/vue'
import { useTimeAgoIntl } from '@vueuse/core'
import { KitAvatar } from '~/components/01.kit/kit-avatar'
import { KitBtn } from '~/components/01.kit/kit-btn'
import { KitDropdown } from '~/components/01.kit/kit-dropdown'
import { KitImage } from '~/components/01.kit/kit-image'
import { KitImageViewer, useImageViewer } from '~/components/01.kit/kit-image-viewer'
import { getPostMediaVariants, getPostViewerMeta } from '~/components/05.modules/post/lib/media-variants'
import { useRequest } from '~/plugins/request'
import { useToast } from '~/shared/composables/use-toast'

interface Props {
  post: PostDetail
  gallery?: boolean
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'clickCard', id: string): void
  (e: 'toggleLike', id: string): void
  (e: 'toggleSave', id: string): void
  (e: 'edit', id: string): void
  (e: 'delete', id: string): void
}>()

const authStore = useAppStore('auth')
const timeAgo = useTimeAgoIntl(() => props.post.createdAt, { locale: 'ru' })
const { isOpen, open, currentIndex } = useImageViewer()

const { user } = storeToRefs(authStore)
const galleryMedia = ref<PostMedia[]>([])
const isGalleryLoading = ref(false)
const menuItems: KitDropdownItem[] = [
  { label: 'Редактировать', value: 'edit', icon: 'mdi:pencil' },
  { label: 'Удалить', value: 'delete', icon: 'mdi:trash-can-outline', isDestructive: true },
]

const location = computed(() => [props.post.city, props.post.country].filter(Boolean).join(', '))
const accessibleMedia = computed(() => props.post.media.filter(media => media.hasAccess !== false))
const coverPhotos = computed(() => {
  const photos = accessibleMedia.value.filter(media => media.type === 'image')
  const ids = props.post.statsDetail?.coverMediaIds
  const selected = Array.from(new Set(ids)).flatMap(id => photos.filter(media => media.id === id))

  if (props.gallery && ids)
    return selected.length ? selected.slice(0, 5) : photos.slice(0, 1)

  return (selected.length ? selected : photos).slice(0, 5)
})
const previewMedia = computed(() => props.gallery ? coverPhotos.value.slice(0, 1) : coverPhotos.value)
const thumbnails = computed(() => props.gallery ? coverPhotos.value.slice(1) : [])
const coverRatio = computed(() => {
  const cover = previewMedia.value[0]

  if (!cover)
    return 0

  const width = cover.width || cover.metadata?.width
  const height = cover.height || cover.metadata?.height

  return width && height ? width / height : 0
})
const wideCover = computed(() => coverRatio.value >= 1.4)
const galleryRatio = computed(() => coverRatio.value || 'var(--fallback-ratio, 1)')
const viewerImages = computed(() => galleryMedia.value.map((media) => {
  const variants = getPostMediaVariants(media)

  return {
    url: media.type === 'video' ? variants.web || media.url : media.url,
    mediaType: media.type,
    alt: media.originalName || 'Медиа поста',
    variants: media.type === 'video'
      ? { ...variants, small: variants.poster || variants.small, medium: variants.poster || variants.medium, large: variants.web || media.url }
      : variants,
    meta: { ...getPostViewerMeta(media), imageId: media.id },
  }
}))
const isOwner = computed(() => !!user.value && user.value.id === props.post.user.id)
const formattedStartDate = computed(() => {
  if (!props.post.startDate)
    return ''

  const d = new Date(props.post.startDate)

  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' })
})
const formattedDuration = computed(() => {
  const hours = props.post.statsDetail?.duration || 0

  if (!hours)
    return ''

  if (hours >= 24 && hours % 24 === 0)
    return `${hours / 24} дн.`

  return `${hours} ч.`
})

async function openGallery(mediaId?: string) {
  if (isGalleryLoading.value)
    return

  isGalleryLoading.value = true
  const postId = props.post.id

  try {
    const detail = await useRequest<PostDetail>({
      key: `post:gallery:${postId}`,
      fn: db => db.posts.getById({ id: postId }),
      onError: () => {
        useToast().error('Не удалось загрузить галерею. Попробуйте ещё раз.')
      },
    })

    if (!detail || props.post.id !== postId)
      return

    galleryMedia.value = detail.media.filter(item => item.hasAccess !== false)

    if (!galleryMedia.value.length) {
      useToast().info('В этом посте нет доступных фото и видео.')

      return
    }

    const index = galleryMedia.value.findIndex(media => media.id === mediaId)
    open(viewerImages.value, Math.max(0, index))
  }
  finally {
    isGalleryLoading.value = false
  }
}
function handleMenuAction(action: string) {
  if (action === 'edit')
    emit('edit', props.post.id)
  else if (action === 'delete')
    emit('delete', props.post.id)
}
function getMainImgUrl(media: PostMedia, index: number) {
  const variants = getPostMediaVariants(media)

  return (index === 0 && variants.large) || variants.medium || media.url
}
</script>

<template>
  <article class="post-card" :class="{ gallery }" @click="$emit('clickCard', post.id)">
    <header class="card-header">
      <div class="author-info">
        <KitAvatar :src="post.user.avatarUrl" :name="post.user.name" size="32" />
        <div class="meta">
          <span class="author-name">{{ post.user.name }}</span>
          <span class="time">{{ timeAgo }}</span>
        </div>
      </div>

      <div class="header-actions" @click.stop>
        <span v-if="location" class="location-badge" :data-kit-tooltip="location">
          <Icon icon="mdi:map-marker-outline" />
          <span>{{ location }}</span>
        </span>

        <KitDropdown
          v-if="isOwner"
          :items="menuItems"
          align="end"
          @update:model-value="handleMenuAction"
        >
          <template #trigger>
            <KitBtn
              variant="text"
              size="xs"
              icon="mdi:dots-horizontal"
              aria-label="Действия с постом"
            />
          </template>
        </KitDropdown>
      </div>
    </header>

    <div v-if="post.media.length" class="media-zone" :class="{ compact: !previewMedia.length }">
      <div v-if="previewMedia.length" class="photo-collage" :class="[`photos-${previewMedia.length}`, { wide: wideCover }]">
        <button
          v-for="(media, index) in previewMedia"
          :key="media.id"
          class="collage-tile"
          type="button"
          :aria-label="`Открыть пост: ${post.title}`"
          @click.stop="emit('clickCard', post.id)"
        >
          <KitImage
            :src="getMainImgUrl(media, index)"
            :thumbhash="getPostMediaVariants(media).thumbhash"
            :alt="media.originalName || post.title"
            object-fit="cover"
          />
          <Icon v-if="media.isPrivate" icon="mdi:lock" class="private-icon" />
        </button>
      </div>
      <div v-else class="no-media">
        <Icon :icon="accessibleMedia.length ? 'mdi:video-outline' : post.media.length ? 'mdi:lock-outline' : 'mdi:image-off-outline'" />
      </div>
      <div v-if="thumbnails.length" class="cover-stack">
        <button
          v-for="(photo, index) in thumbnails"
          :key="photo.id"
          type="button"
          class="cover-thumbnail"
          :disabled="isGalleryLoading"
          :aria-label="`Открыть фото ${index + 2} обложки в галерее`"
          @click.stop="openGallery(photo.id)"
        >
          <KitImage
            :src="getPostMediaVariants(photo).small || getMainImgUrl(photo, index + 1)"
            :thumbhash="getPostMediaVariants(photo).thumbhash"
            alt=""
            object-fit="cover"
          />
          <Icon v-if="photo.isPrivate" icon="mdi:lock" class="private-icon" />
        </button>
      </div>
      <KitBtn
        v-if="accessibleMedia.length"
        class="gallery-button"
        variant="text"
        size="xs"
        :icon="isGalleryLoading ? 'mdi:loading' : 'mdi:image-multiple-outline'"
        :disabled="isGalleryLoading"
        :aria-busy="isGalleryLoading"
        aria-label="Открыть все фото и видео поста"
        @click.stop="openGallery()"
      >
        {{ accessibleMedia.length }}
      </KitBtn>
    </div>

    <div class="story">
      <h3 class="post-title">
        <button type="button" @click.stop="emit('clickCard', post.id)">
          {{ post.title || 'Без названия' }}
        </button>
      </h3>
      <p v-if="post.description?.trim()" class="description">
        {{ post.description }}
      </p>
    </div>

    <div v-if="post.tags.length" class="tags-actions-row">
      <div class="tags-scroll">
        <span
          v-for="tag in post.tags"
          :key="tag"
          class="tag"
        >
          #{{ tag }}
        </span>
      </div>
    </div>

    <div v-if="post.insight?.trim()" class="insight-block">
      <div class="insight-icon">
        <Icon icon="mdi:lightbulb-on-outline" />
      </div>
      <p class="insight-text">
        {{ post.insight }}
      </p>
    </div>

    <footer class="card-footer">
      <div class="interaction-group">
        <button
          class="action-btn like-btn"
          :class="{ active: post.stats?.isLiked }"
          @click.stop="emit('toggleLike', post.id)"
        >
          <Icon :icon="post.stats?.isLiked ? 'mdi:heart' : 'mdi:heart-outline'" />
          <span>{{ post.stats?.likes ?? 0 }}</span>
        </button>

        <button
          class="action-btn save-btn"
          :class="{ active: post.stats?.isSaved }"
          @click.stop="emit('toggleSave', post.id)"
        >
          <Icon :icon="post.stats?.isSaved ? 'mdi:bookmark' : 'mdi:bookmark-outline'" />
          <span>{{ post.stats?.isSaved ? 'Сохранено' : 'Хочу' }}</span>
        </button>
      </div>

      <div v-if="formattedDuration || formattedStartDate" class="stats-preview">
        <span v-if="formattedDuration">{{ formattedDuration }}</span>
        <span v-if="formattedDuration && formattedStartDate" class="divider">•</span>
        <span v-if="formattedStartDate">{{ formattedStartDate }}</span>
      </div>
    </footer>
  </article>
  <KitImageViewer
    v-if="isOpen"
    v-model:visible="isOpen"
    v-model:current-index="currentIndex"
    :images="viewerImages"
    enable-thumbnails
  />
</template>

<style scoped lang="scss">
.post-card {
  background: color-mix(in srgb, var(--bg-primary-color) 85%, var(--bg-secondary-color));
  border-radius: var(--r-l);
  overflow: hidden;
  box-shadow: 0 6px 24px rgb(0 0 0 / 6%);
  display: flex;
  flex-direction: column;
  position: relative;
  cursor: pointer;
  transition: box-shadow 0.2s;
  border: 1px solid color-mix(in srgb, var(--border-secondary-color) 65%, transparent);
  content-visibility: auto;
  contain-intrinsic-size: auto 650px;

  @include hover {
    & {
      box-shadow: var(--s-l);
    }
  }
}

.card-header {
  display: flex;
  align-items: center;
  padding: 12px 16px;
  gap: 8px;
}

.author-info {
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;

  :deep(.kit-avatar) {
    flex-shrink: 0;
    width: 32px;
    height: 32px;
  }

  .meta {
    min-width: 0;
    display: flex;
    flex-direction: column;
    line-height: 1.2;
  }
}

.author-name {
  font-weight: 600;
  font-size: 0.9rem;
  color: var(--fg-primary-color);
}

.time {
  font-size: 0.75rem;
  color: var(--fg-tertiary-color);
}

.header-actions {
  margin-left: auto;
  max-width: 55%;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}

.location-badge {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  color: var(--fg-secondary-color);
  font-size: 0.85rem;

  .iconify {
    flex-shrink: 0;
    font-size: 1.1rem;
  }
}

.author-name,
.location-badge span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gallery {
  content-visibility: visible;

  .media-zone:not(.compact) {
    aspect-ratio: clamp(0.75, v-bind(galleryRatio), 1.6);
  }

  .post-title {
    font-size: 1.2rem;
  }

  .description {
    -webkit-line-clamp: 2;
  }
}

.media-zone {
  position: relative;
  margin: 0 10px;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: var(--r-m);
  background: var(--bg-secondary-color);

  &.compact {
    aspect-ratio: auto;
    height: 96px;
  }

  @media (max-width: 540px) {
    aspect-ratio: 4 / 3;
    margin: 0 6px;
  }
}

.photo-collage {
  display: grid;
  height: 100%;
  gap: 3px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: minmax(0, 1fr);

  &.photos-1 {
    grid-template-columns: 1fr;
  }

  &.photos-3,
  &.photos-4,
  &.photos-5 {
    grid-template-columns: 2fr 1fr;
    grid-template-rows: repeat(2, minmax(0, 1fr));

    .collage-tile:first-child {
      grid-row: 1 / -1;
    }

    &.wide {
      grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
      grid-template-rows: 2fr 1fr;

      .collage-tile:first-child {
        grid-column: 1 / -1;
        grid-row: 1;
      }
    }
  }

  &.photos-3 {
    --columns: 2;
  }

  &.photos-4 {
    --columns: 3;
    grid-template-rows: repeat(3, minmax(0, 1fr));
  }

  &.photos-5 {
    --columns: 4;
    grid-template-columns: 2fr 1fr 1fr;
  }
}

.collage-tile {
  position: relative;
  min-width: 0;
  min-height: 0;
  padding: 0;
  border: 0;
  overflow: hidden;
  cursor: pointer;
  background: var(--bg-tertiary-color);
  :deep(.kit-image-wrapper),
  :deep(.kit-image-container) {
    width: 100%;
    height: 100%;
  }
  @media (hover: hover) and (prefers-reduced-motion: no-preference) {
    :deep(.kit-image-wrapper) {
      transition: transform 350ms ease;
    }

    &:hover :deep(.kit-image-wrapper) {
      transform: scale(1.035);
    }
  }

  &:focus-visible {
    outline: 3px solid var(--fg-accent-color);
    outline-offset: -3px;
  }
}
.private-icon {
  position: absolute;
  z-index: 4;
  filter: drop-shadow(0 1px 2px #222);
  top: 8px;
  right: 8px;
  color: white;
}
.cover-stack {
  position: absolute;
  right: 14px;
  bottom: 14px;
  z-index: 5;
  display: flex;
  align-items: flex-end;
}

.cover-thumbnail {
  position: relative;
  width: clamp(52px, 4vw, 66px);
  aspect-ratio: 1;
  padding: 0;
  overflow: hidden;
  border: 2px solid white;
  border-radius: 10px;
  background: var(--bg-secondary-color);
  box-shadow: 0 2px 8px rgb(0 0 0 / 35%);
  cursor: pointer;
  transform: rotate(4deg);

  & + & {
    margin-left: -10px;
  }

  &:nth-child(odd) {
    transform: translateY(-2px) rotate(-5deg);
  }

  :deep(.kit-image-wrapper),
  :deep(.kit-image-container) {
    width: 100%;
    height: 100%;
  }

  .private-icon {
    top: 3px;
    left: 3px;
    font-size: 13px;
  }

  @media (prefers-reduced-motion: no-preference) {
    transition: transform 180ms ease;
  }

  &:hover,
  &:focus-visible {
    z-index: 1;
    transform: translateY(-7px) scale(1.12);
  }

  &:focus-visible {
    outline: 3px solid var(--fg-accent-color);
    outline-offset: 2px;
  }
}

.gallery-button.kit-btn {
  position: absolute;
  left: 10px;
  bottom: 10px;
  z-index: 16;
  height: 32px;
  min-width: 48px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: rgba(20, 20, 24, 0.5);
  color: #fff;
  box-shadow: none;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  transition: background-color 150ms ease;

  :deep(.kit-btn-content) {
    gap: 6px;
  }
  :deep(.kit-btn-icon) {
    font-size: 16px;
  }

  &:hover {
    background: rgba(20, 20, 24, 0.95);
    color: #fff;
    box-shadow: none;
  }

  &:focus-visible {
    outline: 2px solid #fff;
    outline-offset: 3px;
  }
}
.no-media {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--fg-tertiary-color);
  font-size: 48px;
  width: 100%;
  height: 100%;
}

.story {
  padding: 16px 18px 0;
  overflow-wrap: anywhere;
}

.post-title {
  margin: 0;
  font-size: clamp(1.2rem, 3vw, 1.5rem);
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.25;

  button {
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    letter-spacing: inherit;
    color: var(--fg-primary-color);
    text-align: left;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
}

.description {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  overflow: hidden;
  margin: 6px 0 0;
  line-height: 1.55;
  color: var(--fg-secondary-color);
}

.tags-actions-row {
  padding: 10px 18px 0;
}

.tags-scroll {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  scrollbar-width: none;
  &::-webkit-scrollbar {
    display: none;
  }
}

.tag {
  font-size: 0.8rem;
  white-space: nowrap;
  font-weight: 500;
  color: var(--fg-secondary-color);
}

.insight-block {
  margin: 12px 16px;
  padding: 12px;
  background-color: rgba(var(--bg-accent-color-rgb), 0.1);
  border-radius: var(--r-m);
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.insight-icon {
  color: var(--fg-accent-color);
  font-size: 1.2rem;
  margin-top: 2px;
  flex-shrink: 0;
}

.insight-text {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.5;
  color: var(--fg-primary-color);
  font-style: italic;
}

.card-footer {
  padding: 10px 12px;
  gap: 4px;
  flex-wrap: wrap;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.interaction-group {
  display: flex;
  gap: 12px;
}

.action-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  border: none;
  background: none;
  cursor: pointer;
  color: var(--fg-secondary-color);
  font-size: 0.9rem;
  font-weight: 600;
  padding: 6px 8px;
  border-radius: var(--r-s);
  transition: all 0.2s;

  .iconify {
    font-size: 1.4rem;
  }

  &:hover {
    background-color: var(--bg-hover-color);
    color: var(--fg-primary-color);
  }

  &.like-btn.active {
    color: #ea5455;
  }
  &.save-btn.active {
    color: var(--fg-accent-color);
  }
}

.stats-preview {
  display: flex;
  gap: 8px;
  font-size: 0.8rem;
  color: var(--fg-secondary-color);
  padding: 0 6px;
  .divider {
    opacity: 0.5;
  }
}
</style>
