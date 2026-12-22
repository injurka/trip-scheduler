import type { ImageMetadata } from '~/repositories/image.repository'
import exifr from 'exifr'
import sharp from 'sharp'
import { rgbaToThumbHash } from 'thumbhash'
import { stripMetadataNulls } from './image-metadata-json'
import { extractPhotoRating } from './photo-rating'

type ExtractedImageData = Omit<ImageMetadata, 'variants'>

interface Params {
  metadata: Partial<ExtractedImageData>
  embeddedThumbnailBuffer: Buffer | null
}

const IMAGE_VARIANTS_CONFIG = {
  small: { width: 400, quality: 80 },
  medium: { width: 800, quality: 85 },
  large: { width: 1920, quality: 90 },
}

/**
 * Парсит строку смещения временной зоны (например, "+03:00") в минуты.
 */
function parseTimezoneOffset(offsetString: string | undefined): number | undefined {
  if (!offsetString) {
    return undefined
  }
  if (offsetString.toUpperCase() === 'Z') {
    return 0
  }
  const matches = offsetString.match(/([+-])(\d{2}):(\d{2})/)
  if (!matches) {
    return undefined
  }
  const sign = matches[1] === '-' ? -1 : 1
  const hours = Number.parseInt(matches[2], 10)
  const minutes = Number.parseInt(matches[3], 10)
  return sign * (hours * 60 + minutes)
}

/**
 * Генерирует несколько оптимизированных версий изображения в формате WebP.
 * @param fileBuffer - Буфер исходного изображения.
 * @returns Буферы и фактические размеры созданных версий.
 */
export async function generateImageVariants(fileBuffer: Buffer) {
  const variantDimensions: Record<string, { width: number, height: number }> = {}
  const variants: Record<string, Buffer> = {}
  const image = sharp(fileBuffer).rotate()
  const metadata = await image.metadata()

  const isRotated = Boolean(metadata.orientation && metadata.orientation >= 5 && metadata.orientation <= 8)
  const effectiveWidth = isRotated ? metadata.height : metadata.width

  for (const [name, config] of Object.entries(IMAGE_VARIANTS_CONFIG)) {
    // Не создаем вариант, если он будет больше или равен по ширине оригиналу
    if (effectiveWidth && effectiveWidth > config.width) {
      const { data, info } = await image
        .clone() // Важно клонировать, чтобы операции не влияли друг на друга
        .resize({ width: config.width })
        .webp({ quality: config.quality })
        .toBuffer({ resolveWithObject: true })
      variants[name] = data
      variantDimensions[name] = { width: info.width, height: info.height }
    }
  }

  return { variants, variantDimensions }
}

/**
 * Генерирует компактный Base64 ThumbHash для мгновенного плавного плейсхолдера.
 * Изображение масштабируется до 100x100 в соответствии с рекомендациями алгоритма ThumbHash.
 */
export async function generateThumbHash(fileBuffer: Buffer | Uint8Array): Promise<string | null> {
  try {
    const raw = await sharp(fileBuffer)
      .rotate()
      .resize(100, 100, { fit: 'inside' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })

    const hash = rgbaToThumbHash(raw.info.width, raw.info.height, raw.data)
    return Buffer.from(hash).toString('base64')
  }
  catch (error) {
    console.warn('Не удалось сгенерировать thumbhash:', error)
    return null
  }
}

/**
 * Извлекает и структурирует EXIF и другие метаданные из буфера изображения.
 */
export async function extractAndStructureMetadata(fileBuffer: Buffer): Promise<Params> {
  try {
    const exifrOptions = {
      exif: true,
      gps: true,
      iptc: true,
      xmp: true,
      icc: true,
      interop: true,
      reviveValues: true,
      translateValues: false,
    }

    const [exifData, embeddedThumbnailBuffer, sharpMeta, thumbhash, ratingData] = await Promise.all([
      exifr.parse(fileBuffer, exifrOptions).catch(() => null),
      exifr.thumbnail(fileBuffer).catch(() => null),
      sharp(fileBuffer).metadata(),
      generateThumbHash(fileBuffer),
      exifr.parse(fileBuffer, { xmp: true, mergeOutput: false, translateValues: false, reviveValues: false }).catch(() => null),
    ])

    if (!exifData) {
      const isRotated = Boolean(sharpMeta.orientation && sharpMeta.orientation >= 5 && sharpMeta.orientation <= 8)
      return {
        metadata: {
          width: isRotated ? sharpMeta.height : sharpMeta.width,
          height: isRotated ? sharpMeta.width : sharpMeta.height,
          metadata: {
            thumbhash: thumbhash || undefined,
            rating: extractPhotoRating(ratingData),
            technical: {
              format: sharpMeta.format,
              fileSize: fileBuffer.length,
            },
          },
        },
        embeddedThumbnailBuffer: null,
      }
    }

    const structuredMeta: Partial<ExtractedImageData> = {}

    const takenAtDate = exifData.DateTimeOriginal || exifData.CreateDate
    const offset = exifData.OffsetTimeOriginal ?? exifData.OffsetTime ?? exifData.OffsetTimeDigitized

    if (takenAtDate instanceof Date) {
      const offsetMinutes = parseTimezoneOffset(offset)
      if (offsetMinutes !== undefined) {
        const originalTime = takenAtDate.getTime()
        const timezoneOffset = takenAtDate.getTimezoneOffset()
        const adjustedTime = originalTime - (offsetMinutes + timezoneOffset) * 60 * 1000
        structuredMeta.takenAt = new Date(adjustedTime)
      }
      else {
        structuredMeta.takenAt = takenAtDate
      }
    }

    if (exifData.latitude && exifData.longitude) {
      structuredMeta.latitude = exifData.latitude
      structuredMeta.longitude = exifData.longitude
    }

    const isRotated = Boolean(
      (sharpMeta.orientation && sharpMeta.orientation >= 5 && sharpMeta.orientation <= 8)
      || (exifData.Orientation && exifData.Orientation >= 5 && exifData.Orientation <= 8),
    )

    structuredMeta.width = isRotated ? sharpMeta.height : sharpMeta.width
    structuredMeta.height = isRotated ? sharpMeta.width : sharpMeta.height

    structuredMeta.metadata = stripMetadataNulls({
      thumbhash: thumbhash || undefined,
      rating: extractPhotoRating(ratingData),
      timezoneOffset: parseTimezoneOffset(offset),
      camera: {
        make: exifData.Make,
        model: exifData.Model,
        lens: exifData.LensModel,
        serialNumber: exifData.BodySerialNumber,
      },
      settings: {
        iso: exifData.ISO,
        aperture: exifData.FNumber,
        apertureValue: exifData.ApertureValue,
        shutterSpeed: exifData.ExposureTime ? `1/${Math.round(1 / exifData.ExposureTime)}s` : undefined,
        exposureTime: exifData.ExposureTime,
        focalLength: exifData.FocalLength,
        focalLengthIn35mmFormat: exifData.FocalLengthIn35mmFilm,
        exposureMode: exifData.ExposureMode,
        whiteBalance: exifData.WhiteBalance,
        meteringMode: exifData.MeteringMode,
        flash: exifData.Flash,
      },
      gps: {
        altitude: exifData.GPSAltitude,
        speed: exifData.GPSSpeed,
        bearing: exifData.GPSImgDirection,
        destBearing: exifData.GPSDestBearing,
        gpsDate: exifData.GPSDateStamp && exifData.GPSTimeStamp ? `${exifData.GPSDateStamp} ${exifData.GPSTimeStamp}` : undefined,
      },
      technical: {
        format: sharpMeta.format,
        colorSpace: exifData.ColorSpace,
        orientation: exifData.Orientation,
        fileSize: fileBuffer.length,
        resolutionX: exifData.XResolution,
        resolutionY: exifData.YResolution,
        resolutionUnit: exifData.ResolutionUnit,
      },
      software: {
        software: exifData.Software,
        creator: exifData.CreatorTool,
        copyright: exifData.Copyright,
        modifyDate: exifData.ModifyDate,
      },
      iptc: {
        headline: exifData.Headline,
        caption: exifData.Caption,
        keywords: exifData.Keywords,
        city: exifData.City,
        country: exifData.Country,
      },
    })

    return {
      metadata: structuredMeta,
      embeddedThumbnailBuffer: (embeddedThumbnailBuffer as Buffer) ?? null,
    }
  }
  catch (error) {
    console.warn('Не удалось извлечь метаданные из изображения:', error)

    const [sharpMeta, fallbackThumbhash] = await Promise.all([
      sharp(fileBuffer).metadata().catch(() => null),
      generateThumbHash(fileBuffer).catch(() => null),
    ])
    if (sharpMeta) {
      const isRotated = Boolean(sharpMeta.orientation && sharpMeta.orientation >= 5 && sharpMeta.orientation <= 8)
      return {
        metadata: {
          width: isRotated ? sharpMeta.height : sharpMeta.width,
          height: isRotated ? sharpMeta.width : sharpMeta.height,
          metadata: {
            thumbhash: fallbackThumbhash || undefined,
            technical: {
              format: sharpMeta.format,
              fileSize: fileBuffer.length,
            },
          },
        },
        embeddedThumbnailBuffer: null,
      }
    }

    return {
      metadata: {},
      embeddedThumbnailBuffer: null,
    }
  }
}
