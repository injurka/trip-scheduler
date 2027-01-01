export const REVIEW_COVER_MAX_SIDE = 1280
export const REVIEW_COVER_MAX_BYTES = 400 * 1024

const ENCODE_ERROR = 'Не удалось сжать фото. Попробуйте выбрать другое изображение.'

async function resizeCover(image: HTMLImageElement, canvas: HTMLCanvasElement): Promise<File> {
  const context = canvas.getContext('2d', { alpha: false })

  if (!context)
    throw new Error(ENCODE_ERROR)

  const { naturalWidth: width, naturalHeight: height } = image
  let scale = Math.min(1, REVIEW_COVER_MAX_SIDE / Math.max(width, height))

  // У детализированных снимков размер JPEG зависит от сюжета даже при одинаковом разрешении.
  for (let attempt = 0; attempt < 4; attempt++) {
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    context.imageSmoothingQuality = 'high'
    context.fillStyle = '#fff'
    context.fillRect(
      0,
      0,
      canvas.width,
      canvas.height,
    )
    context.drawImage(
      image,
      0,
      0,
      canvas.width,
      canvas.height,
    )

    const quality = attempt === 0 ? 0.85 : 0.78
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))

    if (!blob?.size || blob.type !== 'image/jpeg')
      break

    if (blob.size <= REVIEW_COVER_MAX_BYTES)
      return new File([blob], 'review-cover.jpg', { type: blob.type })

    scale *= Math.min(0.9, Math.sqrt(REVIEW_COVER_MAX_BYTES / blob.size))
  }

  throw new Error(ENCODE_ERROR)
}

export async function prepareReviewCover(file: File): Promise<File> {
  const image = new Image()
  const url = URL.createObjectURL(file)
  const canvas = document.createElement('canvas')

  try {
    image.src = url
    await image.decode()

    if (!image.naturalWidth || !image.naturalHeight)
      throw new Error('Пустое изображение')

    return await resizeCover(image, canvas)
  }
  catch (cause) {
    const message = image.naturalWidth && image.naturalHeight
      ? ENCODE_ERROR
      : 'Не удалось открыть фото. Выберите изображение в формате JPEG, PNG или WebP.'

    throw new Error(message, { cause })
  }
  finally {
    URL.revokeObjectURL(url)
    image.removeAttribute('src')
    canvas.width = 0
    canvas.height = 0
  }
}
