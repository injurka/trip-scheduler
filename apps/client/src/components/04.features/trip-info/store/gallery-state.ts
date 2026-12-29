export type GallerySort = 'date-desc' | 'date-asc' | 'rating-desc' | 'rating-asc'

export function createGalleryState(tripId: string | null = null) {
  return {
    tripId,
    filterDay: 'all',
    filterRating: 0,
    videosOnly: false,
    withComment: false,
    withGeo: false,
    sortType: 'date-asc' as GallerySort,
    collapsedDays: new Set<string>(),
    lastViewedId: undefined as string | undefined,
  }
}

export type GalleryState = ReturnType<typeof createGalleryState>
