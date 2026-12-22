import { expect, it, spyOn } from 'bun:test'
import sharp from 'sharp'
import { collectMissingSizes } from './image-dimensions.service'
import { s3Service } from './s3.service'

it('skips known sizes and thumbhash, retains successes on storage errors', async () => {
  const keys: string[] = []
  const result = await collectMissingSizes({
    url: 'source.jpg',
    width: 1200,
    height: 900,
    dimensions: { small: { width: 400, height: 300 } },
    variants: { small: 's', medium: 'm', large: 'l', thumbhash: 'hash' },
  }, async (key) => {
    keys.push(key)
    if (key === 'm')
      throw new Error('unavailable')
    return { width: 1000, height: 750 }
  })
  expect(keys).toEqual(['m', 'l'])
  expect(result.sizes).toEqual({ large: { width: 1000, height: 750 } })
  expect(result.failures).toMatchObject([{ variant: 'medium', key: 'm', stage: 's3-header' }])
})

it('reads actual header dimensions including EXIF orientation', async () => {
  const jpeg = await sharp({ create: { width: 900, height: 600, channels: 3, background: 'red' } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer()
  const webp = await sharp(jpeg).rotate().resize(397).webp().toBuffer()
  const get = spyOn(s3Service, 'getObjectStream').mockImplementation(async key => ({
    stream: new Response(key === 'original' ? jpeg : webp).body!,
    status: 206 as const,
    contentType: 'application/octet-stream',
  }))
  try {
    const result = await collectMissingSizes({
      url: 'original',
      width: null,
      height: null,
      dimensions: null,
      variants: { small: 'small' },
    })
    expect(get).toHaveBeenCalledWith('original', 'bytes=0-65535', { throwOnMissing: true })
    expect(result.sizes.original).toEqual({ width: 600, height: 900 })
    expect(result.sizes.small).toEqual({ width: 397, height: 596 })
  }
  finally {
    get.mockRestore()
  }
})

it('distinguishes missing objects, access errors and invalid images without leaking credentials', async () => {
  const get = spyOn(s3Service, 'getObjectStream').mockImplementation(async (key) => {
    if (key === 'missing')
      throw Object.assign(new Error('Missing'), { name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } })
    if (key.includes('private'))
      throw Object.assign(new Error('secret'), { name: 'AccessDenied', $metadata: { httpStatusCode: 403, requestId: 'abc' } })
    return { stream: new Response('invalid').body!, status: 200 as const, contentType: 'image/jpeg' }
  })
  try {
    const { failures } = await collectMissingSizes({
      url: 'bad.jpg',
      width: null,
      height: null,
      dimensions: null,
      variants: { small: 'missing', medium: 'https://secret@host/private.webp?token=secret' },
    })
    expect(failures).toMatchObject([
      { variant: 'small', code: 'NoSuchKey', status: 404 },
      { variant: 'medium', key: 'private.webp', code: 'AccessDenied', status: 403, requestId: 'abc' },
      { variant: 'original', stage: 'sharp-header', key: 'bad.jpg' },
    ])
    expect(JSON.stringify(failures)).not.toContain('secret')
  }
  finally {
    get.mockRestore()
  }
})
