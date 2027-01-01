import type { DestinationReview } from '../src/shared/types/models/destination-review'
import type { GeoPlaceRef } from '../src/shared/types/models/geo-place'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useReviewEditor } from '../src/components/04.features/account/destination-review/composables/use-review-editor'
import { prepareReviewCover } from '../src/components/04.features/account/destination-review/lib/prepare-review-cover'

const db = {
  destinationReviews: { create: vi.fn(), update: vi.fn() },
  files: { uploadFile: vi.fn() },
}

vi.mock('~/shared/store/auth.store', () => ({ useAuthStore: () => ({ user: { id: 'owner' } }) }))
vi.mock('~/shared/composables/use-toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('~/plugins/request', () => ({
  useRequest: ({ fn }: { fn: (service: typeof db) => unknown }) => fn(db),
}))
vi.mock('../src/components/04.features/account/destination-review/lib/prepare-review-cover', () => ({
  prepareReviewCover: vi.fn(),
}))

const city: GeoPlaceRef = {
  id: 'city',
  name: 'Тайнань',
  countryId: 'TW',
  countryCode: 'TW',
  countryName: 'Тайвань',
  regionName: null,
  kind: 'settlement',
  latitude: 22.99,
  longitude: 120.2,
  timezone: null,
  retired: false,
}
const review: DestinationReview = {
  id: 'review',
  trips: [],
  userId: 'owner',
  countryId: 'TW',
  type: 'city',
  city: city.name,
  geoPlaceId: city.id,
  latitude: 23.001,
  longitude: 120.181,
  coverUrl: 'old.jpg',
  coverVariants: { medium: 'old.webp' },
  content: 'На рынке',
  metrics: { food: 4, food_comment: 'Много фруктов' },
  createdAt: '2025-03-02',
  updatedAt: '2025-03-02',
}
const trip: DestinationReview['trips'][number] = {
  tripId: 'spring',
  title: 'Тайвань весной',
  visibility: 'private',
  startDate: '2026-03-12',
  endDate: '2026-03-14',
  dates: ['2026-03-13'],
  hasGallery: true,
}
const original = new File(['original'], 'original.png', { type: 'image/png' })
const cover = new File(['small'], 'cover.jpg', { type: 'image/jpeg' })

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(prepareReviewCover).mockResolvedValue(cover)
  db.destinationReviews.create.mockResolvedValue(review)
  db.destinationReviews.update.mockResolvedValue(review)
  db.files.uploadFile.mockResolvedValue({ url: 'new.jpg', variants: { thumbhash: 'hash' } })
})

describe('destination review editor', () => {
  it('sends only trip ids and dates, and keeps separate selections for each city', async () => {
    const editor = useReviewEditor(null)
    editor.selectCity(city)
    editor.trips.value = [trip, { ...trip, tripId: 'winter', dates: [] }]
    editor.selectCity({ ...city, id: 'another' })
    expect(editor.trips.value).toEqual([])
    editor.selectCity(city)
    await editor.save()
    expect(db.destinationReviews.create.mock.calls[0][0].trips).toEqual([
      { tripId: 'spring', dates: ['2026-03-13'] },
      { tripId: 'winter', dates: [] },
    ])
  })

  it('omits unchanged links and explicitly clears the last trip', async () => {
    const editor = useReviewEditor({ ...review, trips: [trip] })
    expect(editor.hasChanges.value).toBe(false)
    editor.form.content = 'Обновлено'
    await editor.save()
    expect(db.destinationReviews.update.mock.calls[0][0].trips).toBeUndefined()
    editor.form.content = review.content!
    editor.trips.value = []
    expect(editor.hasChanges.value).toBe(true)
    await editor.save()
    expect(db.destinationReviews.update.mock.calls[1][0].trips).toEqual([])
  })

  it('prefills the country and pin, preserves manual corrections and clears stale coordinates', () => {
    const editor = useReviewEditor(null)
    expect(editor.canSave.value).toBe(false)
    expect(editor.hasChanges.value).toBe(false)
    editor.selectCity(city)
    expect(editor.form.countryId).toBe('TW')
    expect(editor.coordinates.value).toEqual([120.2, 22.99])
    expect(editor.canSave.value).toBe(true)
    editor.setPin([181, 22.99876543])
    editor.selectCity(city)
    expect(editor.coordinates.value).toEqual([-179, 22.998765])
    editor.selectCountry('JP')
    expect(editor.form.city).toBeNull()
    expect(editor.coordinates.value).toBeNull()
    expect(editor.canSave.value).toBe(false)
  })

  it('saves an island with its own catalog id and coordinates', async () => {
    const editor = useReviewEditor(null)
    editor.selectCity({
      ...city,
      id: 'liuqiu',
      kind: 'island',
      name: 'Сяолюцю',
      latitude: 22.34045,
      longitude: 120.37151,
    })
    expect(editor.canSave.value).toBe(true)
    await editor.save()
    expect(db.destinationReviews.create).toHaveBeenCalledWith(expect.objectContaining({
      countryId: 'TW',
      geoPlaceId: 'liuqiu',
      latitude: 22.34045,
      longitude: 120.37151,
    }))
  })

  it('rejects missing or out-of-bounds coordinates, but accepts zero', async () => {
    const editor = useReviewEditor(null)
    editor.selectCity(city)

    for (const value of ['', '  ', 'foo', -91, 91, Infinity]) {
      editor.form.latitude = value
      expect(await editor.save()).toBeNull()
    }

    editor.form.latitude = 0
    editor.form.longitude = 181
    expect(await editor.save()).toBeNull()
    expect(db.destinationReviews.create).not.toHaveBeenCalled()
    editor.form.longitude = 0
    await editor.save()
    expect(db.destinationReviews.create).toHaveBeenCalledWith(expect.objectContaining({
      geoPlaceId: city.id,
      latitude: 0,
      longitude: 0,
      coverUrl: null,
    }))
  })

  it('retains saved coordinates and comments, removes the entire cover, and can undo removal', async () => {
    const editor = useReviewEditor(review)
    expect(editor.hasChanges.value).toBe(false)
    await editor.chooseCover(null)
    expect(editor.hasChanges.value).toBe(true)
    editor.restoreCover()
    expect(editor.hasChanges.value).toBe(false)
    await editor.chooseCover(null)
    await editor.save()
    expect(db.files.uploadFile).not.toHaveBeenCalled()
    expect(db.destinationReviews.update).toHaveBeenCalledWith(expect.objectContaining({
      id: review.id,
      latitude: review.latitude,
      longitude: review.longitude,
      content: review.content,
      metrics: expect.objectContaining(review.metrics),
      coverUrl: null,
      coverVariants: null,
    }))
    expect(review.coverUrl).toBe('old.jpg')
  })

  it('keeps a country-only review editable without assigning a city', async () => {
    const editor = useReviewEditor({ ...review, type: 'country', geoPlaceId: null, city: null })
    await editor.save()
    expect(db.destinationReviews.update).toHaveBeenCalledWith(expect.objectContaining({
      type: 'country',
      geoPlaceId: null,
      city: null,
      coverUrl: review.coverUrl,
    }))
  })

  it('blocks duplicate submissions and keeps the draft after failed processing or upload', async () => {
    const editor = useReviewEditor(null)
    editor.selectCity(city)
    vi.mocked(prepareReviewCover).mockRejectedValueOnce(new Error('Некорректный файл'))
    const pending = editor.chooseCover(original)
    expect(editor.canSave.value).toBe(false)
    await pending
    expect(editor.coverError.value).toBe('Некорректный файл')
    expect(await editor.save()).toBeNull()
    expect(db.files.uploadFile).not.toHaveBeenCalled()

    await editor.chooseCover(original)
    db.files.uploadFile.mockResolvedValueOnce(null)
    expect(await editor.save()).toBeNull()
    expect(db.destinationReviews.create).not.toHaveBeenCalled()
    expect(editor.file.value).toBe(cover)
    expect(editor.canSave.value).toBe(true)

    await Promise.all([editor.save(), editor.save()])
    expect(db.files.uploadFile).toHaveBeenCalledTimes(2)
    expect(db.files.uploadFile).toHaveBeenLastCalledWith(
      cover,
      'owner',
      'review',
      'cover',
    )
    expect(db.destinationReviews.create).toHaveBeenCalledTimes(1)
    expect(db.destinationReviews.create).toHaveBeenCalledWith(expect.objectContaining({ coverUrl: 'new.jpg' }))
    expect(db.destinationReviews.create.mock.calls[0][0].trips).toBeUndefined()
  })

  it('retries an update without uploading the same processed photo again', async () => {
    const editor = useReviewEditor(review)
    await editor.chooseCover(original)
    db.destinationReviews.update.mockResolvedValueOnce(null)
    expect(await editor.save()).toBeNull()
    expect(editor.canSave.value).toBe(true)
    await editor.save()
    expect(db.files.uploadFile).toHaveBeenCalledTimes(1)
    expect(db.destinationReviews.update).toHaveBeenCalledTimes(2)
    expect(db.destinationReviews.update).toHaveBeenLastCalledWith(expect.objectContaining({
      id: review.id,
      coverUrl: 'new.jpg',
      coverVariants: { thumbhash: 'hash' },
    }))
  })
})
