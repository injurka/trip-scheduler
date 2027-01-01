import { randomBytes } from 'node:crypto'
import { describe, expect, it, spyOn } from 'bun:test'
import sharp from 'sharp'
import { imageUploadService } from './image-upload.service'
import { quotaService } from './quota.service'
import { prepareReviewCover } from './review-cover'
import { s3Service } from './s3.service'

const owner = { userId: 'owner', userRole: 'user', entityId: 'owner', placement: 'cover' }

describe('destination review covers', () => {
  it('stores one auto-oriented preview and charges exactly its byte size', async () => {
    const save = spyOn(s3Service, 'uploadFile').mockResolvedValue(undefined)
    const check = spyOn(quotaService, 'checkStorageQuota').mockResolvedValue(undefined)
    const charge = spyOn(quotaService, 'incrementStorageUsage').mockResolvedValue(undefined)
    try {
      const buffer = await sharp({ create: { width: 3000, height: 1500, channels: 3, background: 'red' } })
        .withMetadata({ orientation: 6 })
        .png()
        .toBuffer()
      const file = { name: 'photo.png', type: 'image/png', size: buffer.length }
      const result = await imageUploadService.processUpload('review', { ...owner, buffer, file })

      expect(save).toHaveBeenCalledTimes(1)
      const [path, data, mime] = save.mock.calls[0]
      expect(path).toMatch(/^reviews\/owner\/covers\/[^/]+\.jpg$/)
      expect(mime).toBe('image/jpeg')
      expect(await sharp(data).metadata()).toMatchObject({ format: 'jpeg', width: 640, height: 1280 })
      expect(check).toHaveBeenCalledWith('owner', data.length)
      expect(charge).toHaveBeenCalledWith('owner', data.length)
      expect(result.dbRecord?.url).toBe(path)
      expect(result.variants?.thumbhash).toBeTruthy()
    }
    finally {
      save.mockRestore()
      check.mockRestore()
      charge.mockRestore()
    }
  })

  it('reduces a noisy image even when its dimensions already fit', async () => {
    const raw = { width: 1280, height: 1280, channels: 3 as const }
    const original = await sharp(randomBytes(raw.width * raw.height * raw.channels), { raw }).jpeg({ quality: 98 }).toBuffer()
    expect(original.length).toBeGreaterThan(400 * 1024)
    const { data } = await prepareReviewCover(original)
    expect(data.length).toBeLessThanOrEqual(400 * 1024)
    const { width, height } = await sharp(data).metadata()
    expect(Math.max(width, height)).toBeLessThanOrEqual(1280)
  })

  it('keeps the app JPEG without recompression or enlargement', async () => {
    const buffer = await sharp({ create: { width: 700, height: 360, channels: 3, background: 'blue' } }).jpeg().toBuffer()
    expect((await prepareReviewCover(buffer)).data).toBe(buffer)
  })

  it('rejects non-images and multipart uploads that would bypass normalization', async () => {
    await expect(prepareReviewCover(Buffer.from('video'))).rejects.toMatchObject({ status: 415 })
    const request = { ...owner, fileName: 'cover.jpg', fileType: 'image/jpeg', fileSize: 30 * 1024 * 1024 }
    await expect(imageUploadService.initiateMultipart('review', request)).rejects.toMatchObject({ status: 400 })
    await expect(imageUploadService.completeMultipart('review', {
      ...request,
      key: 'reviews/owner/covers/cover.jpg',
      uploadId: 'upload',
      parts: [],
    })).rejects.toMatchObject({ status: 400 })
  })
})
