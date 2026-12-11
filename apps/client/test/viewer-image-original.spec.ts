import type { Memory } from '~/shared/types/models/memory'
import type { TripMedia } from '~/shared/types/models/trip'
import { describe, expect, it } from 'vitest'
import { memoryToViewerImage, tripMediaToViewerImage } from '~/components/05.modules/trip-info/lib/helpers'

function makeMedia(overrides: Partial<TripMedia> = {}): TripMedia {
  return {
    id: 'media-1',
    tripId: 'trip-1',
    originalName: 'beach.jpg',
    name: 'beach.jpg',
    url: 'media/trip-1/beach.jpg',
    fileType: 'image/jpeg',
    placement: 'route',
    createdAt: '2026-11-22T10:00:00.000Z',
    sizeBytes: 4_000_000,
    variants: {
      small: 'media/trip-1/beach-small.webp',
      medium: 'media/trip-1/beach-medium.webp',
      large: 'media/trip-1/beach-large.webp',
      thumbhash: '1QcSHQRnh493V4dIh4eXh1h4kJUI',
    },
    ...overrides,
  }
}

describe('tripMediaToViewerImage', () => {
  it('keeps the original media url so the viewer can load full quality', () => {
    const media = makeMedia()
    const image = tripMediaToViewerImage(media)

    expect(image.url).toBe(media.url)
    expect(image.url).not.toBe(media.variants?.large)
    expect(image.variants).toEqual(media.variants)
  })

  it('keeps the web variant for videos so the player gets a browser-friendly mp4', () => {
    const media = makeMedia({
      url: 'media/trip-1/clip.mp4',
      fileType: 'video/mp4',
      mediaType: 'video',
      variants: {
        poster: 'media/trip-1/clip-poster.webp',
        web: 'media/trip-1/clip-web.mp4',
      },
    })
    const image = tripMediaToViewerImage(media)

    expect(image.url).toBe('media/trip-1/clip-web.mp4')
    expect(image.mediaType).toBe('video')
  })

  it('falls back to the original video when no web variant exists', () => {
    const media = makeMedia({
      url: 'media/trip-1/clip.mov',
      fileType: 'video/quicktime',
      mediaType: 'video',
      variants: { poster: 'media/trip-1/clip-poster.webp' },
    })

    expect(tripMediaToViewerImage(media).url).toBe(media.url)
  })
})

describe('memoryToViewerImage', () => {
  it('passes the original image url through', () => {
    const media = makeMedia()
    const memory: Memory = {
      id: 'memory-1',
      title: '',
      tripId: media.tripId,
      timestamp: media.createdAt,
      comment: 'Волны',
      imageId: media.id,
      image: media,
      sourceActivityId: 'activity-1',
      createdAt: media.createdAt,
      updatedAt: media.createdAt,
    }
    const image = memoryToViewerImage(memory)

    expect(image?.url).toBe(media.url)
    expect(image?.variants).toEqual(media.variants)
    expect(image?.caption).toBe('Волны')
  })
})
