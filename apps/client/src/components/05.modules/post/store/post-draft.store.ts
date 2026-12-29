import type {
  CreatePostInput,
  PostDetail,
  PostMedia,
  TimelineBlock,
  TimelineBlockType,
  TimelineStage,
  UpdatePostInput,
  WhitelistUser,
} from '~/shared/types/models/post'
import type { TripMedia } from '~/shared/types/models/trip'
import { defineStore } from 'pinia'
import { v4 as uuidv4 } from 'uuid'
import { toRaw } from 'vue'
import { useRequest } from '~/plugins/request'
import { useToast } from '~/shared/composables/use-toast'
import { readTimelineMedia } from '../lib/media-timeline'
import { EPostRequestKeys } from './post.store'

type ClientPostMedia = PostMedia & { file?: File }

// Keep unsaved sorting and privacy choices while refreshing server thumbnails.
function mergeRefreshedMedia(
  current: PostMedia[],
  remote: PostMedia[],
  beforeIds: Set<string>,
  dirty: boolean,
) {
  const remaining = new Map(remote.map(media => [media.id, media]))
  const local: PostMedia[] = []

  for (const media of current) {
    const fresh = remaining.get(media.id)

    if (fresh && dirty) {
      local.push({ ...fresh, isPrivate: media.isPrivate ?? fresh.isPrivate })
      remaining.delete(media.id)
    }
    else if (!fresh && !beforeIds.has(media.id)) {
      local.push(media)
    }
  }

  return dirty ? [...local, ...remaining.values()] : [...remote, ...local]
}

export interface AiGeneratedBlock {
  type: 'text' | 'location' | 'route'
  content?: string | null
  name?: string | null
  address?: string | null
  coords?: { lat: number, lng: number } | null
  from?: string | null
  to?: string | null
  transport?: 'walk' | 'transit' | 'car' | null
  distance?: string | null
  duration?: string | null
}

export interface AiGeneratedStage {
  title?: string | null
  day?: number | null
  time?: string | null
  blocks?: AiGeneratedBlock[] | null
}

export interface AiGeneratedPostData {
  title?: string | null
  insight?: string | null
  description?: string | null
  country?: string | null
  tags?: string[] | null
  stages?: AiGeneratedStage[] | null
}

function defaultPostState(): PostDetail {
  return {
    id: uuidv4(),
    title: '',
    insight: '',
    city: '',
    country: '',
    latitude: 0,
    longitude: 0,
    startDate: '',
    tags: [],
    media: [],
    whitelist: [],
    whitelistUserIds: [],
    elements: [],
    statsDetail: { views: 0, duration: 0 },
    stages: [],
    user: { id: '', name: '', avatarUrl: '' },
    stats: { likes: 0, saves: 0, isLiked: false, isSaved: false },
    createdAt: new Date().toISOString(),
    description: '',
    status: 'draft',
  }
}

function optionalText(value: string | null | undefined): string | undefined {
  return value || undefined
}

function buildCreatePostPayload(post: PostDetail): CreatePostInput {
  return {
    title: post.title || 'Новый маршрут',
    insight: optionalText(post.insight),
    description: optionalText(post.description),
    country: optionalText(post.country),
    startDate: optionalText(post.startDate),
    latitude: post.latitude ?? undefined,
    longitude: post.longitude ?? undefined,
    tags: toRaw(post.tags) || [],
    status: 'draft',
    statsDetail: { duration: post.statsDetail?.duration || 0, coverMediaIds: post.statsDetail?.coverMediaIds, activityTrack: post.statsDetail?.activityTrack },
  }
}

function toAiTextBlock(block: AiGeneratedBlock, id: string): TimelineBlock {
  return { id, type: 'text', content: block.content || '' }
}

function toAiLocationBlock(block: AiGeneratedBlock, id: string): TimelineBlock {
  return {
    id,
    type: 'location',
    coords: block.coords || { lat: 0, lng: 0 },
    name: block.name || '',
    address: block.address || '',
  }
}

function toAiRouteBlock(block: AiGeneratedBlock, id: string): TimelineBlock {
  return {
    id,
    type: 'route',
    from: block.from || '',
    to: block.to || '',
    distance: block.distance || '',
    duration: block.duration || '',
    distanceMeters: 0,
    transport: block.transport || 'walk',
    points: [],
    geometry: [],
  }
}

function toAiTimelineBlock(block: AiGeneratedBlock): TimelineBlock {
  const id = uuidv4()

  if (block.type === 'text')
    return toAiTextBlock(block, id)

  if (block.type === 'location')
    return toAiLocationBlock(block, id)

  return toAiRouteBlock(block, id)
}

function toAiTimelineStage(stage: AiGeneratedStage, index: number): TimelineStage {
  return {
    id: uuidv4(),
    title: stage.title ?? `Этап ${index + 1}`,
    day: stage.day || 1,
    time: stage.time || '',
    order: index,
    blocks: stage.blocks?.map(toAiTimelineBlock) ?? [],
  }
}

function serializeTimelineBlock(block: TimelineBlock): PostDetail['elements'][number]['content'][number] {
  switch (block.type) {
    case 'text':
      return { id: block.id, type: 'markdown' as const, text: block.content || '' }
    case 'gallery':
      return {
        id: block.id,
        type: 'gallery' as const,
        imageIds: block.images.map(image => image.id),
        displayType: block.displayType || 'grid',
      }
    case 'location':
      return {
        id: block.id,
        type: 'location' as const,
        location: { lat: block.coords.lat, lng: block.coords.lng, label: block.name, address: block.address },
      }
    case 'route': {
      const route = block

      return {
        id: block.id,
        type: 'route' as const,
        route: {
          from: route.from,
          to: route.to,
          points: route.points || [],
          geometry: route.geometry || [],
          distance: route.distance,
          duration: route.duration,
          distanceMeters: route.distanceMeters,
          transport: route.transport,
        },
      }
    }
  }
}

function toPostElement(stage: TimelineStage, index: number) {
  const day = 'day' in stage && typeof stage.day === 'number' ? stage.day : 1

  return {
    title: stage.title,
    day,
    time: stage.time || null,
    content: stage.blocks.map(serializeTimelineBlock),
    order: index,
  }
}

export function buildPostElements(stages: TimelineStage[]) {
  return stages
    .filter(stage => stage.blocks.length > 0 || stage.title !== 'Начало' || stage.time)
    .map(toPostElement)
}

function buildUpdatePostPayload(
  post: PostDetail,
  publishStatus: 'draft' | 'completed',
  elements: ReturnType<typeof buildPostElements>,
  mediaPrivacy: Record<string, boolean>,
): Partial<UpdatePostInput> {
  return {
    title: post.title || 'Новый маршрут',
    insight: optionalText(post.insight),
    description: optionalText(post.description),
    country: optionalText(post.country),
    startDate: optionalText(post.startDate),
    latitude: post.latitude ?? undefined,
    longitude: post.longitude ?? undefined,
    tags: toRaw(post.tags) || [],
    status: publishStatus,
    statsDetail: { duration: post.statsDetail.duration || 0, coverMediaIds: post.statsDetail.coverMediaIds, activityTrack: post.statsDetail.activityTrack },
    mediaIds: post.media.map(media => media.id),
    mediaPrivacy,
    whitelistUserIds: (post.whitelist || []).map(user => user.id),
    elements,
  }
}

function clearDraftCacheForPost(postId: string, isNewPost: boolean) {
  if (typeof localStorage === 'undefined')
    return

  localStorage.removeItem(`trip_scheduler_post_draft_${postId}`)
  const newDraftKey = 'trip_scheduler_post_draft_new'

  if (isNewPost) {
    localStorage.removeItem(newDraftKey)

    return
  }

  try {
    const cached = JSON.parse(localStorage.getItem(newDraftKey) || 'null')

    if (cached?.createdServerId === postId || cached?.post?.id === postId)
      localStorage.removeItem(newDraftKey)
  }
  catch { /* Ignore a corrupt cache; the server remains authoritative. */ }
}

/**
 * Локальное сжатие изображений для предпросмотра без зависания UI
 */
function generateThumbnail(file: File, maxWidth = 800): Promise<string> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      let width = img.width
      let height = img.height

      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width)
        width = maxWidth
      }

      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')

      if (ctx) {
        ctx.drawImage(
          img,
          0,
          0,
          width,
          height,
        )
        canvas.toBlob((blob) => {
          if (blob) {
            resolve(URL.createObjectURL(blob))
          }
          else {
            resolve(url)
          }

          canvas.width = 0
          canvas.height = 0
        }, 'image/jpeg', 0.8)
      }
      else {
        resolve(url)
      }

      URL.revokeObjectURL(url)
    }
    img.onerror = () => resolve(url)
    img.src = url
  })
}

export const usePostDraftStore = defineStore('post-draft', {
  state: () => ({
    post: defaultPostState() as PostDetail,
    isDirty: false,
    isSaving: false,
    createdServerId: null as string | null,
    isNewPost: true,
    creationPromise: null as Promise<string | null> | null,
    activeUploads: 0,
  }),

  actions: {
    initDraft(existingPost?: PostDetail, isNew?: boolean) {
      if (existingPost) {
        this.post = JSON.parse(JSON.stringify(existingPost))

        if (!this.post.statsDetail) {
          this.post.statsDetail = { views: 0, duration: 0 }
        }

        if (!this.post.stages) {
          this.post.stages = []
        }

        if (!this.post.media) {
          this.post.media = []
        }

        if (!this.post.whitelist) {
          this.post.whitelist = []
        }

        if (!this.post.whitelistUserIds) {
          this.post.whitelistUserIds = []
        }
      }
      else {
        this.post = defaultPostState()
      }

      this.isNewPost = isNew !== undefined ? isNew : !existingPost
      this.createdServerId = this.isNewPost ? null : this.post.id
      this.isDirty = false
    },

    async ensurePostCreated(): Promise<string | null> {
      if (this.creationPromise)
        return this.creationPromise

      this.creationPromise = this.createServerDraft()

      try {
        return await this.creationPromise
      }
      finally { this.creationPromise = null }
    },

    async createServerDraft() {
      if (this.createdServerId)
        return this.createdServerId

      if (!this.isNewPost)
        return this.post.id

      const payload = buildCreatePostPayload(this.post)

      let newId: string | null = null
      await useRequest<{ id: string }>({
        key: EPostRequestKeys.CREATE,
        fn: db => db.posts.create(payload),
        onSuccess: (data) => {
          if (data) {
            newId = data.id
            this.createdServerId = data.id
            this.post.id = data.id
          }
        },
      })

      return newId
    },

    async uploadSingleMedia(file: File): Promise<PostMedia | null> {
      this.activeUploads++

      try {
        const postId = await this.ensurePostCreated()

        if (!postId)
          return null

        const capture = await readTimelineMedia(file)

        let result: PostMedia | null = null
        const isVideo = file.type.startsWith('video/') || /\.(?:mp4|webm|mov|mkv|avi|ogg|quicktime)$/i.test(file.name)

        await useRequest<TripMedia>({
          key: `post:upload-instant:${uuidv4()}`,
          fn: db => db.files.uploadFile(
            file,
            postId,
            'post',
            'content',
            null,
            null,
            { capturedAt: capture.capturedAt, captureSource: capture.source, latitude: capture.latitude, longitude: capture.longitude },
          ),
          onSuccess: (uploaded) => {
            if (uploaded) {
              const newMedia: PostMedia = {
                id: uploaded.id,
                type: isVideo ? 'video' : 'image',
                url: uploaded.url,
                isPrivate: false,
                hasAccess: true,
                metadata: { ...uploaded.metadata, capturedAt: capture.capturedAt },
                takenAt: capture.capturedAt || uploaded.takenAt,
                latitude: capture.latitude ?? uploaded.latitude,
                longitude: capture.longitude ?? uploaded.longitude,
                variants: uploaded.variants,
                originalName: uploaded.originalName,
                marks: [],
              }
              this.post.media.push(newMedia)
              this.isDirty = true
              result = newMedia
            }
          },
          onError: ({ error }) => {
            useToast().error(`Ошибка загрузки ${file.name}: ${error.customMessage}`)
          },
        })

        return result
      }
      finally { this.activeUploads-- }
    },

    async refreshMedia() {
      const id = this.createdServerId || (!this.isNewPost ? this.post.id : null)

      if (!id)
        return

      const beforeIds = new Set(this.post.media.map(media => media.id))
      await useRequest<PostDetail>({
        key: `post:refresh-media:${id}`,
        fn: db => db.posts.getById({ id }),
        onSuccess: (data) => {
          if (!data)
            return

          const remote = data.media || []
          this.post.media = mergeRefreshedMedia(
            this.post.media,
            remote,
            beforeIds,
            this.isDirty,
          )

          for (const stage of this.post.stages || []) {
            for (const block of stage.blocks) {
              if (block.type === 'gallery') {
                block.images = block.images.flatMap(image => this.post.media.filter(media => media.id === image.id))
              }
            }
          }
        },
      })
    },

    async discardDraft(): Promise<boolean> {
      const id = this.createdServerId || (!this.isNewPost ? this.post.id : null)

      if (id) {
        const result = await useRequest({ key: `post:discard:${id}`, fn: db => db.posts.delete({ id }) })

        if (!result)
          return false
      }

      localStorage.removeItem('trip_scheduler_post_draft_new')

      if (id)
        localStorage.removeItem(`trip_scheduler_post_draft_${id}`)

      this.initDraft(undefined, true)

      return true
    },

    async removeGlobalMedia(mediaId: string): Promise<boolean> {
      const deleted = await useRequest({
        key: `post:delete-media:${mediaId}`,
        fn: db => db.posts.deleteMedia({ id: mediaId }),
      })

      if (!deleted)
        return false

      const mediaToRemove = this.post.media.find(m => m.id === mediaId)

      if (mediaToRemove && mediaToRemove.url.startsWith('blob:')) {
        URL.revokeObjectURL(mediaToRemove.url)
      }

      this.post.media = this.post.media.filter(m => m.id !== mediaId)

      if (this.post.stages) {
        this.post.stages.forEach((stage) => {
          stage.blocks.forEach((block) => {
            if (block.type === 'gallery') {
              block.images = block.images.filter(img => img.id !== mediaId)
            }
          })
        })
      }

      this.isDirty = true

      return true
    },

    applyAiGeneratedData(data: AiGeneratedPostData) {
      if (data.title)
        this.post.title = data.title

      if (data.insight)
        this.post.insight = data.insight

      if (data.description)
        this.post.description = data.description

      if (data.country)
        this.post.country = data.country

      if (data.tags)
        data.tags.forEach(tag => this.addTag(tag))

      if (data.stages && data.stages.length > 0) {
        this.post.stages = data.stages.map(toAiTimelineStage)
      }

      this.isDirty = true
    },

    async generateWithAi(text: string) {
      const result = await useRequest<AiGeneratedPostData>({
        key: EPostRequestKeys.GENERATE,
        fn: db => db.posts.generateFromText({ text }),
        onSuccess: (data) => {
          if (data) {
            this.applyAiGeneratedData(data)
            useToast().success('Пост успешно сгенерирован!')
          }
        },
        onError: ({ error }) => {
          useToast().error(error.customMessage || 'Ошибка при генерации поста.')
        },
      })

      return Boolean(result)
    },

    async addGlobalMedia(files: File[], onProgress?: (count: number) => void): Promise<ClientPostMedia[]> {
      const newMedia: ClientPostMedia[] = []

      let count = 0

      for (const file of files) {
        let thumbUrl = ''
        const isVideo = file.type.startsWith('video/') || /\.(?:mp4|webm|mov|mkv|avi|ogg|quicktime)$/i.test(file.name)

        if (file.type.startsWith('image/')) {
          thumbUrl = await generateThumbnail(file, 800)
        }
        else {
          thumbUrl = URL.createObjectURL(file)
        }

        const media: ClientPostMedia = {
          id: uuidv4(),
          type: isVideo ? 'video' : 'image',
          url: thumbUrl,
          isPrivate: false,
          hasAccess: true,
          marks: [],
          file,
          originalName: file.name,
        }
        newMedia.push(media)
        this.post.media.push(media)
        count++

        if (onProgress) {
          onProgress(count)
        }
      }

      this.isDirty = true

      return newMedia
    },

    toggleMediaPrivacy(mediaId: string) {
      const media = this.post.media.find(m => m.id === mediaId)

      if (media) {
        media.isPrivate = !media.isPrivate
        this.isDirty = true
      }
    },

    addWhitelistUser(user: WhitelistUser) {
      if (!this.post.whitelist) {
        this.post.whitelist = []
      }

      if (this.post.whitelist.some(u => u.id === user.id))
        return

      this.post.whitelist.push(user)
      this.isDirty = true
    },

    removeWhitelistUser(userId: string) {
      if (!this.post.whitelist)
        return

      this.post.whitelist = this.post.whitelist.filter(u => u.id !== userId)
      this.isDirty = true
    },

    addTag(tag: string) {
      if (!tag)
        return

      const lowerTag = tag.trim().toLowerCase()

      if (this.post.tags.includes(lowerTag))
        return

      this.post.tags.push(lowerTag)
      this.isDirty = true
    },

    removeTag(tag: string) {
      this.post.tags = this.post.tags.filter(t => t !== tag)
      this.isDirty = true
    },

    addStage() {
      if (!this.post.stages)
        this.post.stages = []

      const lastStage = this.post.stages.length > 0 ? this.post.stages[this.post.stages.length - 1] : null
      const lastDay = lastStage && 'day' in lastStage && typeof lastStage.day === 'number' ? lastStage.day : 1

      this.post.stages.push({
        id: uuidv4(),
        day: lastDay,
        time: '',
        title: 'Новый этап',
        order: this.post.stages.length,
        blocks: [],
      })
      this.isDirty = true
    },

    removeStage(index: number) {
      if (!this.post.stages)
        return

      this.post.stages.splice(index, 1)
      this.isDirty = true
    },

    updateStage(stageId: string, payload: Partial<TimelineStage>) {
      if (!this.post.stages)
        return

      const stage = this.post.stages.find(s => s.id === stageId)

      if (stage) {
        Object.assign(stage, payload)
        this.isDirty = true
      }
    },

    reorderStages(newOrder: TimelineStage[]) {
      this.post.stages = newOrder
      this.isDirty = true
    },

    addBlock(stageId: string, type: TimelineBlockType) {
      if (!this.post.stages)
        return

      const stage = this.post.stages.find(s => s.id === stageId)

      if (!stage)
        return

      let newBlock: TimelineBlock | null = null

      if (type === 'text') {
        newBlock = { id: uuidv4(), type: 'text', content: '' }
      }
      else if (type === 'gallery') {
        newBlock = {
          id: uuidv4(),
          type: 'gallery',
          images: [],
          comment: '',
          displayType: 'grid',
        }
      }
      else if (type === 'location') {
        newBlock = {
          id: uuidv4(),
          type: 'location',
          coords: { lat: 0, lng: 0 },
          name: '',
          address: '',
        }
      }
      else if (type === 'route') {
        newBlock = {
          id: uuidv4(),
          type: 'route',
          from: '',
          to: '',
          distance: '',
          duration: '',
          distanceMeters: 0,
          transport: 'walk',
          points: [],
          geometry: [],
        }
      }

      if (newBlock) {
        stage.blocks.push(newBlock)
        this.isDirty = true
      }
    },

    removeBlock(stageId: string, blockId: string) {
      if (!this.post.stages)
        return

      const stage = this.post.stages.find(s => s.id === stageId)

      if (stage) {
        stage.blocks = stage.blocks.filter(b => b.id !== blockId)
        this.isDirty = true
      }
    },

    updateBlock(stageId: string, blockId: string, payload: Partial<TimelineBlock>) {
      if (!this.post.stages)
        return

      const stage = this.post.stages.find(s => s.id === stageId)
      const block = stage?.blocks.find(b => b.id === blockId)

      if (block) {
        Object.assign(block, payload)
        this.isDirty = true
      }
    },

    async savePost(_isNew: boolean, publishStatus: 'draft' | 'completed' = 'draft') {
      this.isSaving = true

      if (!this.post.stages)
        this.post.stages = []

      try {
        const postId = await this.ensurePostCreated()

        if (!postId)
          throw new Error('Не удалось получить ID поста')

        const elements = buildPostElements(this.post.stages)

        const mediaPrivacy: Record<string, boolean> = {}
        this.post.media.forEach((m) => {
          mediaPrivacy[m.id] = !!m.isPrivate
        })

        const payload = buildUpdatePostPayload(
          this.post,
          publishStatus,
          elements,
          mediaPrivacy,
        )

        await useRequest({
          key: EPostRequestKeys.UPDATE,
          fn: db => db.posts.update({ id: postId, data: payload }),
          onError: ({ error }) => {
            throw new Error(error.customMessage || 'Ошибка при сохранении поста.')
          },
        })

        this.isDirty = false
        this.post.status = publishStatus
        clearDraftCacheForPost(postId, this.isNewPost)

        return postId
      }
      catch (e) {
        console.error('Save error', e)
        this.isSaving = false
        throw e
      }
      finally {
        this.isSaving = false
      }
    },
  },
})
