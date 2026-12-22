import type { ImageViewerImage } from '../src/models/types'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { useImageViewerUi } from '../src/composables/use-image-viewer-ui'

describe('useImageViewerUi - dynamic variants', () => {
  it('extracts standard small, medium, large, original qualities', () => {
    const currentImage = ref<ImageViewerImage | null>({
      url: 'https://example.com/orig.jpg',
      variants: {
        small: 'https://example.com/small.jpg',
        medium: 'https://example.com/med.jpg',
        large: 'https://example.com/lg.jpg',
      },
    })

    const ui = useImageViewerUi({
      currentImage,
      containerRef: ref(null),
      thumbnailsRef: ref(null),
    })

    const values = ui.qualityItems.value.map(item => item.value)
    expect(values).toEqual(['small', 'medium', 'large', 'original'])
  })

  it('dynamically extracts arbitrary custom variant keys and formats labels', () => {
    const currentImage = ref<ImageViewerImage | null>({
      url: 'https://example.com/main.jpg',
      variants: {
        'preview': 'https://example.com/prev.jpg',
        'hd': 'https://example.com/hd.jpg',
        '4k': 'https://example.com/4k.jpg',
        'customVariant': 'https://example.com/custom.jpg',
      },
    })

    const ui = useImageViewerUi({
      currentImage,
      containerRef: ref(null),
      thumbnailsRef: ref(null),
    })

    const items = ui.qualityItems.value
    const values = items.map(item => item.value)
    expect(values).toContain('preview')
    expect(values).toContain('hd')
    expect(values).toContain('4k')
    expect(values).toContain('customVariant')
    expect(values).toContain('original')

    const item4k = items.find(i => i.value === '4k')
    expect(item4k?.label).toBe('4K (Ultra HD)')

    const custom = items.find(i => i.value === 'customVariant')
    expect(custom?.label).toBe('CustomVariant')
  })

  it('correctly resolves displayUrl for selected dynamic quality and fallbacks', () => {
    const currentImage = ref<ImageViewerImage | null>({
      url: 'https://example.com/orig.jpg',
      variants: {
        '4k': 'https://example.com/4k.jpg',
        'medium': 'https://example.com/med.jpg',
      },
    })

    const qualityModel = ref('4k')
    const ui = useImageViewerUi({
      currentImage,
      containerRef: ref(null),
      thumbnailsRef: ref(null),
      qualityModel,
    })

    expect(ui.displayUrl.value).toBe('https://example.com/4k.jpg')

    qualityModel.value = 'original'
    expect(ui.displayUrl.value).toBe('https://example.com/orig.jpg')

    // fallback when key is not in variants
    qualityModel.value = 'nonexistent'
    expect(ui.displayUrl.value).toBe('https://example.com/med.jpg')
  })
})

describe('useImageViewerUi - download', () => {
  function createUi(image: ImageViewerImage) {
    const currentImage = ref<ImageViewerImage | null>(image)
    return useImageViewerUi({
      currentImage,
      containerRef: ref(null),
      thumbnailsRef: ref(null),
    })
  }

  function mockDownloadEnvironment() {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['image-bytes']),
    })
    vi.stubGlobal('fetch', fetchMock)

    if (!URL.createObjectURL)
      Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:mock', configurable: true })
    if (!URL.revokeObjectURL)
      Object.defineProperty(URL, 'revokeObjectURL', { value: () => {}, configurable: true })

    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})

    let downloadedName = ''
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloadedName = this.download
    })

    return { fetchMock, getDownloadedName: () => downloadedName }
  }

  it('downloads the original url (not the largest variant) when asked for original', async () => {
    const { fetchMock, getDownloadedName } = mockDownloadEnvironment()
    const ui = createUi({
      url: 'https://example.com/trips/photo.jpg',
      variants: { large: 'https://example.com/trips/photo-large.webp' },
      alt: 'Trip Media',
      meta: { takenAt: '2026-11-04T19:35:00', technical: { format: 'jpeg' } },
    })

    await ui.downloadCurrentImage('original')

    expect(fetchMock).toHaveBeenCalledWith('https://example.com/trips/photo.jpg')
    expect(getDownloadedName()).toBe('photo-2026-11-04_19-35-00.jpg')
    expect(ui.isDownloading.value).toBe(false)
  })

  it('falls back to the selected quality and sanitizes alt when there is no takenAt', async () => {
    const { fetchMock, getDownloadedName } = mockDownloadEnvironment()
    const ui = createUi({
      url: 'https://example.com/trips/photo',
      variants: { large: 'https://example.com/trips/photo-large.webp' },
      alt: 'Sunset/beach',
    })
    ui.selectedQuality.value = 'large'

    await ui.downloadCurrentImage()

    expect(fetchMock).toHaveBeenCalledWith('https://example.com/trips/photo-large.webp')
    expect(getDownloadedName()).toBe('Sunset_beach.jpg')
  })

  it('does not download when the response is not ok', async () => {
    const { fetchMock, getDownloadedName } = mockDownloadEnvironment()
    fetchMock.mockResolvedValueOnce({ ok: false, status: 401 })
    const ui = createUi({ url: 'https://example.com/trips/photo.jpg' })

    await ui.downloadCurrentImage('original')

    expect(getDownloadedName()).toBe('')
    expect(ui.isDownloading.value).toBe(false)
  })
})

it('shows only stored dimensions without resolving additional files', () => {
  const resolveUrl = vi.fn((url: string) => url)
  const currentImage = ref<ImageViewerImage>({
    url: 'original.jpg',
    meta: { width: 3024, height: 4032, variantDimensions: { small: { width: 400, height: 533 } } },
    variants: { small: 'preview.webp', medium: 'legacy.webp' },
  })
  const ui = useImageViewerUi({ currentImage, containerRef: ref(null), thumbnailsRef: ref(null), resolveUrl })
  resolveUrl.mockClear()
  expect(ui.qualityItems.value.map(item => item.label)).toEqual([
    'Быстрый просмотр (400×533)',
    'Стандартное',
    'Оригинал (3024×4032)',
  ])
  expect(resolveUrl).not.toHaveBeenCalled()
  currentImage.value = { url: 'other.jpg' }
  expect(ui.qualityItems.value[0]?.label).toBe('Оригинал')
})
