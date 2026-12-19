import type { ImageViewerImage } from '~/components/01.kit/kit-image-viewer'

export function locatePhotos(images: ImageViewerImage[]) {
  return images.flatMap((image) => {
    const { latitude, longitude } = image.meta ?? {}

    if (typeof latitude !== 'number' || typeof longitude !== 'number'
      || !(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) {
      return []
    }

    const coords: [number, number] = [longitude, latitude]
    const preview = image.mediaType === 'video' ? image.variants?.poster : image.variants?.small || image.url

    return [{ image, coords, preview }]
  })
}

export type MapPhoto = ReturnType<typeof locatePhotos>[number]

export function groupPhotos(photos: MapPhoto[], project: (coords: MapPhoto['coords']) => { x: number, y: number }) {
  const groups: { x: number, y: number, cover: MapPhoto, images: ImageViewerImage[] }[] = []

  for (const photo of photos) {
    const { x, y } = project(photo.coords)
    const group = groups.find(g => Math.abs(g.x - x) < 70 && Math.abs(g.y - y) < 70)

    if (group)
      group.images.push(photo.image)
    else
      groups.push({ x, y, cover: photo, images: [photo.image] })
  }

  return groups
}
