import { HTTPException } from 'hono/http-exception'
import sharp from 'sharp'

const MAX_SIDE = 1280
const MAX_BYTES = 400 * 1024
const RESIZE_OPTIONS = { fit: 'inside', withoutEnlargement: true } as const

export async function prepareReviewCover(buffer: Buffer) {
  try {
    const image = sharp(buffer)
    const meta = await image.metadata()
    if (!['jpeg', 'png', 'webp', 'gif', 'heif', 'tiff'].includes(meta.format))
      throw new Error('Unsupported image format')

    // The app already sends a resized JPEG. Avoid a second lossy encoding.
    if (meta.format === 'jpeg' && !meta.exif && !meta.xmp && !meta.iptc
      && buffer.length <= MAX_BYTES && Math.max(meta.width, meta.height) <= MAX_SIDE) {
      return { data: buffer, info: meta }
    }

    // Decode a large photo only once. Retry from these pixels, never from a JPEG preview.
    const pixels = await image.autoOrient()
      .resize(MAX_SIDE, MAX_SIDE, RESIZE_OPTIONS)
      .flatten({ background: '#fff' })
      .raw()
      .toBuffer({ resolveWithObject: true })

    for (const [side, quality] of [[MAX_SIDE, 84], [MAX_SIDE, 70], [960, 72], [720, 70], [540, 65]]) {
      const result = await sharp(pixels.data, { raw: pixels.info })
        .resize(side, side, RESIZE_OPTIONS)
        .jpeg({ quality })
        .toBuffer({ resolveWithObject: true })

      if (result.data.length <= MAX_BYTES)
        return result
    }
  }
  catch {
    throw new HTTPException(415, { message: 'Не удалось прочитать фото для обложки.' })
  }
  throw new HTTPException(413, { message: 'Не удалось уменьшить фото для обложки.' })
}
