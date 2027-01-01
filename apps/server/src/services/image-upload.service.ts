import type { EntityType, IUploadHandler, UploadContext, UploadMetadata, UploadResult } from '../models/image-upload'
import path from 'node:path'
import { db } from 'db'
import { postMedia, tripImagePlacementEnum, tripImages } from 'db/schema'
import { eq } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'
import sharp from 'sharp'
import { blogService } from '~/modules/blog/blog.service'
import { imageService } from '~/modules/image/image.service'
import { postService } from '~/modules/post/post.service'
import { blogRepository } from '~/repositories/blog.repository'
import { applyImportedImageRating } from '~/repositories/memory.repository'
import { postRepository } from '~/repositories/post.repository'
import { tripRepository } from '~/repositories/trip.repository'
import { userRepository } from '~/repositories/user.repository'
import { generateFilePaths, saveFile } from '~/services/file-storage.service'
import { extractAndStructureMetadata, generateImageVariants, generateThumbHash } from '~/services/image-metadata.service'
import { fileUploadsCounter, fileUploadSizeBytesHistogram } from '~/services/metrics.service'
import { quotaService } from '~/services/quota.service'
import { prepareReviewCover } from '~/services/review-cover'
import { s3Service } from '~/services/s3.service'
import { trackPendingPostUpload } from '~/services/storage-cleanup.service'
import { videoProcessingService } from '~/services/video-processing.service'

function parsePlacement(value: string | null | undefined) {
  const placement = tripImagePlacementEnum.enumValues.find(item => item === value)
  if (!placement)
    throw new HTTPException(400, { message: 'Некорректный тип размещения.' })
  return placement
}

const tripHandler: IUploadHandler = {
  async validate({ userId, userRole, entityId, placement, buffer }) {
    parsePlacement(placement)
    const trip = await tripRepository.getById(entityId)
    if (!trip)
      throw new HTTPException(404, { message: 'Путешествие не найдено.' })
    const hasAccess = trip.userId === userId || userRole === 'admin' || await tripRepository.hasAccess(entityId, userId)
    if (!hasAccess)
      throw new HTTPException(403, { message: 'Нет прав.' })
    await quotaService.checkStorageQuota(trip.userId, buffer.length)
  },
  getFolderPath: ({ entityId, placement }) => `trips/${entityId}/${placement}`,
  async afterSave({ entityId, placement }, { url, size, metadata, variants, mediaType }) {
    return await imageService.create(entityId, url, metadata.originalName || 'file', parsePlacement(placement), size, { takenAt: null, latitude: null, longitude: null, width: null, height: null, ...metadata, metadata: metadata.metadata ?? null, variants }, mediaType)
  },
}

const postHandler: IUploadHandler = {
  async validate({ userId, userRole, entityId, buffer }) {
    const post = await postRepository.findById(entityId)
    if (!post)
      throw new HTTPException(404, { message: 'Пост не найден.' })
    if (post.userId !== userId && userRole !== 'admin')
      throw new HTTPException(403, { message: 'Нет прав.' })
    await quotaService.checkStorageQuota(userId, buffer.length)
  },
  getFolderPath: ({ entityId }) => `posts/${entityId}`,
  async afterSave({ entityId }, { url, size, metadata, variants, mediaType }) {
    return await postService.createMedia(entityId, url, metadata.originalName || 'file', size, { ...metadata, variants, mediaType })
  },
}

const blogHandler: IUploadHandler = {
  async validate({ userRole, entityId }) {
    if (userRole !== 'admin')
      throw new HTTPException(403, { message: 'Доступ запрещен' })
    const blog = await blogRepository.findById(entityId)
    if (!blog)
      throw new HTTPException(404, { message: 'Блог не найден.' })
  },
  getFolderPath: ({ entityId, placement }) => `blogs/${entityId}/${placement === 'cover' ? 'cover' : 'content'}`,
  async afterSave({ entityId, placement }, { url, variants, metadata }) {
    if (placement === 'cover')
      await blogService.updateCoverImage(entityId, url)
    return { url, variants, metadata }
  },
}

const avatarHandler: IUploadHandler = {
  async validate({ userId, entityId }) {
    if (userId !== entityId)
      throw new HTTPException(403, { message: 'Нельзя менять чужой аватар.' })
  },
  getFolderPath: ({ userId }) => `avatars/${userId}`,
  async afterSave({ userId }, { url }) {
    return await userRepository.update(userId, { avatarUrl: url })
  },
}

const userCoverHandler: IUploadHandler = {
  async validate({ userId, entityId, buffer }) {
    if (userId !== entityId)
      throw new HTTPException(403, { message: 'Нельзя менять чужую обложку.' })
    await quotaService.checkStorageQuota(userId, buffer.length)
  },
  getFolderPath: ({ userId }) => `covers/${userId}`,
  async afterSave({ userId }, { url }) {
    const currentUser = await userRepository.getById(userId)
    const oldCoverUrl = currentUser?.coverUrl
    if (oldCoverUrl && !oldCoverUrl.startsWith('http://') && !oldCoverUrl.startsWith('https://')) {
      try {
        await s3Service.deleteFiles([oldCoverUrl])
      }
      catch (e) {
        console.error('[Upload] Failed to delete old user cover:', e)
      }
    }
    return await userRepository.update(userId, { coverUrl: url })
  },
}

const reviewHandler: IUploadHandler = {
  async validate({ userId, buffer }) {
    // Multipart goes directly to storage and bypasses cover normalization.
    if (!buffer.length)
      throw new HTTPException(400, { message: 'Загрузите обложку впечатления одним файлом.' })
    await quotaService.checkStorageQuota(userId, buffer.length)
  },
  getFolderPath: ({ userId }) => `reviews/${userId}/covers`,
  async afterSave(ctx, { url, variants, metadata }) {
    return { url, variants, metadata }
  },
}

const highlightHandler: IUploadHandler = {
  async validate({ userId, buffer }) {
    await quotaService.checkStorageQuota(userId, buffer.length)
  },
  getFolderPath: ({ userId }) => `highlights/${userId}`,
  async afterSave(ctx, { url, variants, metadata }) {
    // Возвращаем просто URL, сохраняться в БД будет через отдельный метод TRPC
    return { url, variants, metadata }
  },
}

const handlers: Record<EntityType, IUploadHandler> = {
  'trip': tripHandler,
  'post': postHandler,
  'blog': blogHandler,
  'avatar': avatarHandler,
  'user-cover': userCoverHandler,
  'review': reviewHandler,
  'highlight': highlightHandler,
}

export class ImageUploadService {
  async processUpload(entityType: EntityType, ctx: UploadContext): Promise<UploadResult> {
    const uploadId = crypto.randomUUID()
    const startedAt = performance.now()
    const stageMs: Record<string, number> = {}
    let stage = 'validate'
    let stageStartedAt = startedAt

    const setStage = (nextStage: string) => {
      const now = performance.now()
      stageMs[stage] = Math.round(now - stageStartedAt)
      stage = nextStage
      stageStartedAt = now
    }

    const details = () => ({
      uploadId,
      entityType,
      bytes: ctx.buffer.length,
      stage,
      elapsedMs: Math.round(performance.now() - startedAt),
      stageMs: { ...stageMs, [stage]: Math.round(performance.now() - stageStartedAt) },
    })
    const pending = setInterval(() => console.warn('[Upload] Still processing', details()), 30_000)

    try {
      const result = await this.storeUpload(entityType, ctx, setStage)
      if (performance.now() - startedAt >= 10_000)
        console.warn('[Upload] Slow upload completed', details())
      return result
    }
    catch (error) {
      console.warn('[Upload] Failed', details())
      throw error
    }
    finally {
      clearInterval(pending)
    }
  }

  private async storeUpload(entityType: EntityType, ctx: UploadContext, setStage: (stage: string) => void): Promise<UploadResult> {
    const handler = handlers[entityType]
    if (!handler)
      throw new HTTPException(400, { message: 'Неизвестный тип сущности.' })

    if (entityType === 'review') {
      setStage('reviewCover')
      const { data, info } = await prepareReviewCover(ctx.buffer)
      ctx = {
        ...ctx,
        buffer: data,
        file: { name: 'cover.jpg', type: 'image/jpeg', size: data.length },
        customMetadata: { originalName: ctx.file.name, width: info.width, height: info.height },
      }
      setStage('validate')
    }
    await handler.validate(ctx)

    const folderPath = handler.getFolderPath(ctx)
    const fileName = entityType === 'avatar' ? 'avatar.webp' : ctx.file.name
    const paths = generateFilePaths(folderPath, fileName)

    let processedBuffer = ctx.buffer
    let variants: Record<string, Buffer> = {}
    let thumbhash: string | null = null
    const isVideo = ctx.file.type.startsWith('video/') || /\.(?:mp4|webm|mov|mkv|avi|ogg|quicktime)$/i.test(fileName)
    const isImage = !isVideo && (ctx.file.type.startsWith('image/') || /\.(?:jpg|jpeg|png|webp|avif|gif)$/i.test(fileName))
    const mediaType: 'image' | 'video' = isVideo ? 'video' : 'image'
    let metadata: UploadMetadata = { originalName: ctx.file.name, mediaType, ...ctx.customMetadata }

    if (isImage) {
      try {
        if (entityType === 'avatar') {
          setStage('avatar')
          processedBuffer = await sharp(ctx.buffer).resize({ width: 400, height: 400, fit: 'cover' }).webp({ quality: 90 }).toBuffer()
        }
        if (entityType === 'avatar' || entityType === 'review') {
          thumbhash = await generateThumbHash(processedBuffer)
          // For an already optimized JPEG, this is the first actual pixel decode.
          if (!thumbhash && entityType === 'review')
            throw new Error('Invalid review cover')
          if (thumbhash) {
            metadata.thumbhash = thumbhash
            metadata.metadata = { ...(metadata.metadata || {}), thumbhash }
          }
        }
        else {
          setStage('metadata')
          const metaResult = await extractAndStructureMetadata(ctx.buffer)
          thumbhash = metaResult.metadata.metadata?.thumbhash ?? null
          metadata = { ...metadata, ...metaResult.metadata }
          metadata.metadata = {
            ...(metaResult.metadata?.metadata || {}),
            ...ctx.customMetadata,
          }
          setStage('variants')
          const generated = await generateImageVariants(ctx.buffer)
          variants = generated.variants
          metadata.metadata.variantDimensions = generated.variantDimensions
        }
      }
      catch (e) {
        console.error('Sharp error:', e)
        throw new HTTPException(415, { message: 'Ошибка обработки изображения.' })
      }
    }
    else {
      metadata.metadata = {
        ...ctx.customMetadata,
      }
    }

    const variantUrls: Record<string, string> = {}
    let variantsTotalSize = 0

    setStage('trackPendingPost')
    if (entityType === 'post')
      await trackPendingPostUpload([paths.path, ...Object.keys(variants).map(paths.getVariantPaths)], paths.path)

    setStage('s3Variants')
    await Promise.all(
      Object.entries(variants).map(async ([name, variantBuffer]) => {
        const vPaths = paths.getVariantPaths(name)
        await saveFile(vPaths, variantBuffer, 'image/webp')
        variantUrls[name] = vPaths
        variantsTotalSize += variantBuffer.length
      }),
    )

    if (thumbhash) {
      variantUrls.thumbhash = thumbhash
    }

    const originalMime = entityType === 'avatar' ? 'image/webp' : ctx.file.type
    setStage('s3Original')
    await saveFile(paths.path, processedBuffer, originalMime)

    const totalSize = processedBuffer.length + variantsTotalSize

    setStage('saveRecord')
    const dbRecord = await handler.afterSave(ctx, { url: paths.path, variants: variantUrls, size: totalSize, metadata, mediaType })

    if (mediaType === 'video' && dbRecord && 'id' in dbRecord && typeof dbRecord.id === 'string') {
      videoProcessingService.processVideoBackground(dbRecord.id, paths.path).catch((err) => {
        console.error('[Upload] Error in background video processing:', err)
      })
    }

    if (entityType !== 'avatar' && entityType !== 'blog' && entityType !== 'post') {
      setStage('storageQuota')
      await quotaService.incrementStorageUsage(ctx.userId, totalSize)
    }

    fileUploadsCounter.inc({ placement: entityType })
    fileUploadSizeBytesHistogram.observe({ placement: entityType }, totalSize)

    return { url: paths.path, variants: variantUrls, dbRecord, metadata }
  }

  async initiateMultipart(
    entityType: EntityType,
    ctx: {
      userId: string
      userRole: string
      entityId: string
      placement?: string | null
      fileName: string
      fileSize: number
      fileType: string
    },
  ) {
    const handler = handlers[entityType]
    if (!handler)
      throw new HTTPException(400, { message: 'Неизвестный тип сущности.' })

    await handler.validate({
      userId: ctx.userId,
      userRole: ctx.userRole,
      entityId: ctx.entityId,
      placement: ctx.placement,
      buffer: Buffer.alloc(0),
      file: { name: ctx.fileName, size: ctx.fileSize, type: ctx.fileType },
    })

    await quotaService.checkStorageQuota(ctx.userId, ctx.fileSize)

    const folderPath = handler.getFolderPath({
      userId: ctx.userId,
      userRole: ctx.userRole,
      entityId: ctx.entityId,
      placement: ctx.placement,
      buffer: Buffer.alloc(0),
      file: { name: ctx.fileName, size: ctx.fileSize, type: ctx.fileType },
    })

    const paths = generateFilePaths(folderPath, ctx.fileName)
    const uploadId = await s3Service.createMultipartUpload(paths.path, ctx.fileType)
    if (entityType === 'post') {
      try {
        await trackPendingPostUpload([paths.path], paths.path, uploadId)
      }
      catch (error) {
        await s3Service.abortMultipartUpload(paths.path, uploadId)
        throw error
      }
    }

    return {
      uploadId,
      key: paths.path,
      chunkSize: 10 * 1024 * 1024, // 10MB
    }
  }

  private async validatePostKey(key: string, userId: string, userRole: string) {
    if (!key.startsWith('posts/'))
      return
    const post = await postRepository.findById(key.split('/')[1])
    if (!post || (post.userId !== userId && userRole !== 'admin'))
      throw new HTTPException(403, { message: 'Нет доступа к медиатеке поста.' })
  }

  async uploadChunk(key: string, uploadId: string, partNumber: number, chunkBuffer: Buffer | Uint8Array, userId: string, userRole: string) {
    await this.validatePostKey(key, userId, userRole)
    return await s3Service.uploadPart(key, uploadId, partNumber, chunkBuffer)
  }

  async completeMultipart(
    entityType: EntityType,
    ctx: {
      userId: string
      userRole: string
      entityId: string
      placement?: string | null
      uploadId: string
      key: string
      parts: { PartNumber: number, ETag: string }[]
      fileName: string
      fileSize: number
      customMetadata?: Record<string, unknown>
    },
  ) {
    const handler = handlers[entityType]
    if (!handler)
      throw new HTTPException(400, { message: 'Неизвестный тип сущности.' })

    const validationContext: UploadContext = {
      userId: ctx.userId,
      userRole: ctx.userRole,
      entityId: ctx.entityId,
      placement: ctx.placement,
      file: { name: ctx.fileName, size: ctx.fileSize, type: 'application/octet-stream' } as File,
      buffer: Buffer.alloc(0),
    }
    await handler.validate(validationContext)
    const expectedFolder = `${handler.getFolderPath(validationContext)}/`
    if (!ctx.key.startsWith(expectedFolder) || ctx.key.slice(expectedFolder.length).includes('/'))
      throw new HTTPException(403, { message: 'Файл не принадлежит этой сущности.' })
    await s3Service.completeMultipartUpload(ctx.key, ctx.uploadId, ctx.parts)

    const isVideo = /\.(?:mp4|webm|mov|mkv|avi|ogg|quicktime)$/i.test(ctx.fileName)
    const mediaType: 'image' | 'video' = isVideo ? 'video' : 'image'
    let metadata: UploadMetadata = {
      originalName: ctx.fileName,
      mediaType,
      ...ctx.customMetadata,
    }

    const uploadCtx: UploadContext = {
      userId: ctx.userId,
      userRole: ctx.userRole,
      entityId: ctx.entityId,
      placement: ctx.placement,
      buffer: Buffer.alloc(0),
      file: { name: ctx.fileName, size: ctx.fileSize, type: isVideo ? 'video/mp4' : 'application/octet-stream' },
      customMetadata: ctx.customMetadata,
    }

    // Capture metadata is required by the caller before creating a memory.
    // Preview generation remains asynchronous and cannot delay/erase capture time.
    let preparedImage: { buffer: Buffer, extracted: Awaited<ReturnType<typeof extractAndStructureMetadata>> } | undefined
    if (entityType === 'trip' && ctx.placement === 'memories' && mediaType === 'image') {
      const original = await s3Service.getFile(ctx.key)
      if (!original?.buffer)
        throw new HTTPException(503, { message: 'Не удалось прочитать загруженное фото.' })
      const buffer = Buffer.from(original.buffer)
      const extracted = await extractAndStructureMetadata(buffer)
      metadata = { ...metadata, ...extracted.metadata }
      preparedImage = { buffer, extracted }
    }

    const dbRecord = await handler.afterSave(uploadCtx, {
      url: ctx.key,
      variants: {},
      size: ctx.fileSize,
      metadata,
      mediaType,
    })

    if (mediaType === 'video' && dbRecord && 'id' in dbRecord && typeof dbRecord.id === 'string') {
      videoProcessingService.processVideoBackground(dbRecord.id, ctx.key).catch((err) => {
        console.error('[MultipartUpload] Error in background video processing:', err)
      })
    }
    else if (mediaType === 'image' && dbRecord && 'id' in dbRecord && typeof dbRecord.id === 'string') {
      this.processImageBackground(dbRecord.id, entityType, ctx.key, ctx.userId, preparedImage).catch((err) => {
        console.error('[MultipartUpload] Error in background image processing:', err)
      })
    }

    if (entityType !== 'avatar' && entityType !== 'blog' && entityType !== 'post') {
      await quotaService.incrementStorageUsage(ctx.userId, ctx.fileSize)
    }

    fileUploadsCounter.inc({ placement: entityType })
    fileUploadSizeBytesHistogram.observe({ placement: entityType }, ctx.fileSize)

    return { url: ctx.key, variants: {}, dbRecord, metadata }
  }

  async processImageBackground(
    imageId: string,
    entityType: EntityType,
    s3Key: string,
    userId: string,
    prepared?: { buffer: Buffer, extracted: Awaited<ReturnType<typeof extractAndStructureMetadata>> },
  ): Promise<void> {
    try {
      const s3Res = prepared ? { buffer: prepared.buffer } : await s3Service.getFile(s3Key)
      if (!s3Res || !s3Res.buffer) {
        console.warn(`[ImageUploadService] Could not fetch buffer for image ${s3Key}`)
        return
      }

      const fileBuffer = Buffer.isBuffer(s3Res.buffer) ? s3Res.buffer : Buffer.from(s3Res.buffer)
      const metaResult = prepared?.extracted ?? await extractAndStructureMetadata(fileBuffer)
      const { variants, variantDimensions } = await generateImageVariants(fileBuffer)

      const dirName = path.dirname(s3Key)
      const ext = path.extname(s3Key)
      const baseName = path.basename(s3Key, ext)
      const variantUrls: Record<string, string> = {}
      let variantsTotalSize = 0

      const variantPaths = Object.keys(variants).map(name => `${dirName}/${baseName}-${name}.webp`.replace(/\\/g, '/'))
      if (entityType === 'post') {
        await trackPendingPostUpload(variantPaths, s3Key)
      }

      await Promise.all(
        Object.entries(variants).map(async ([name, variantBuffer]) => {
          const vPath = `${dirName}/${baseName}-${name}.webp`.replace(/\\/g, '/')
          await saveFile(vPath, variantBuffer, 'image/webp')
          variantUrls[name] = vPath
          variantsTotalSize += variantBuffer.length
        }),
      )

      const resolvedThumbhash = metaResult.metadata.metadata?.thumbhash
      if (resolvedThumbhash) {
        variantUrls.thumbhash = resolvedThumbhash
      }

      if (entityType === 'trip') {
        await db.transaction(async (tx) => {
          await tx.select({ id: tripImages.id }).from(tripImages).where(eq(tripImages.id, imageId)).for('update')
          const existing = await tx.query.tripImages.findFirst({
            where: eq(tripImages.id, imageId),
          })
          if (existing) {
            const metadataResult = metaResult.metadata
            const currentMeta = (existing.metadata as Record<string, unknown>) || {}
            const currentVariants = (existing.variants as Record<string, string>) || {}
            await tx.update(tripImages)
              .set({
                takenAt: metadataResult?.takenAt ?? existing.takenAt,
                latitude: metadataResult?.latitude ?? existing.latitude,
                longitude: metadataResult?.longitude ?? existing.longitude,
                width: metadataResult?.width || existing.width,
                height: metadataResult?.height || existing.height,
                variants: { ...currentVariants, ...variantUrls },
                metadata: {
                  ...currentMeta,
                  ...(metadataResult?.metadata || {}),
                  variantDimensions,
                  ...(resolvedThumbhash ? { thumbhash: resolvedThumbhash } : {}),
                },
              })
              .where(eq(tripImages.id, imageId))
            await applyImportedImageRating(tx, imageId, metadataResult.metadata?.rating)
          }
        })
      }
      else if (entityType === 'post') {
        const existing = await db.query.postMedia.findFirst({
          where: eq(postMedia.id, imageId),
        })
        if (existing) {
          const currentMeta = (existing.metadata as Record<string, unknown>) || {}
          const currentVariants = (existing.variants as Record<string, string>) || {}
          await db.update(postMedia)
            .set({
              width: metaResult.metadata?.width || existing.width,
              height: metaResult.metadata?.height || existing.height,
              variants: { ...currentVariants, ...variantUrls },
              metadata: {
                ...currentMeta,
                ...(metaResult.metadata?.metadata || {}),
                variantDimensions,
                ...(resolvedThumbhash ? { thumbhash: resolvedThumbhash } : {}),
              },
            })
            .where(eq(postMedia.id, imageId))
        }
      }

      if (variantsTotalSize > 0 && entityType !== 'avatar' && entityType !== 'blog' && entityType !== 'post') {
        await quotaService.incrementStorageUsage(userId, variantsTotalSize)
      }
    }
    catch (err) {
      console.error(`[ImageUploadService] Error in background image processing imageId=${imageId}:`, err)
    }
  }

  async abortMultipart(key: string, uploadId: string, userId: string, userRole: string) {
    await this.validatePostKey(key, userId, userRole)
    await s3Service.abortMultipartUpload(key, uploadId)
  }
}

export const imageUploadService = new ImageUploadService()
