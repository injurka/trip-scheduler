import { describe, expect, it } from 'bun:test'
import { groupPhotos, locatePhotos } from '../src/renderer/components/04.features/trip-info/trip-memories/lib/map-photos'

function image(longitude: number, latitude = 0) {
  return { url: 'photo.jpg', meta: { longitude, latitude } }
}

describe('memory map', () => {
  it('keeps zero coordinates and skips invalid locations', () => {
    expect(locatePhotos([image(0), image(181), image(1, 91), image(Number.NaN), { url: 'missing' }]).map(p => p.coords)).toEqual([[0, 0]])
  })

  it('splits nearby places on zoom and keeps coincident photos in gallery order', () => {
    const images = [image(1), image(2), image(1)]
    const photos = locatePhotos(images)
    expect(groupPhotos(photos, ([x]) => ({ x, y: 0 }))[0].images).toEqual(images)
    expect(groupPhotos(photos, ([x]) => ({ x: x * 100, y: 0 })).map(g => g.images)).toEqual([[images[0], images[2]], [images[1]]])
  })
})
