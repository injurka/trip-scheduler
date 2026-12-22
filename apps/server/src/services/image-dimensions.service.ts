import { db } from 'db'
import { highlights, postMedia, tripImages } from 'db/schema'
import { and, count, eq, getTableName, gt, ne, or, sql } from 'drizzle-orm'
import sharp from 'sharp'
import { measureDbQuery } from '~/lib/db-monitoring'
import { s3Service } from './s3.service'

interface Dimensions { width: number, height: number }
const names = ['small', 'medium', 'large'] as const

async function readSize(key: string) {
  const header = await s3Service.getObjectStream(key, 'bytes=0-65535')
  if (!header)
    return null

  const bytes = await new Response(header.stream).arrayBuffer()
  let info = await sharp(bytes).metadata().catch(() => null)
  if (!info && header.status === 206 && bytes.byteLength === 65536) {
    // Large EXIF blocks can push the image header beyond the first range.
    const file = await s3Service.getFile(key)
    if (file)
      info = await sharp(file.buffer).metadata()
  }
  if (!info?.width || !info.height)
    return null
  return info.orientation && info.orientation >= 5 && info.orientation <= 8
    ? { width: info.height, height: info.width }
    : { width: info.width, height: info.height }
}

export async function collectMissingSizes(row: {
  url: string
  width: number | null
  height: number | null
  variants: Record<string, string> | null
  dimensions: Record<string, Dimensions> | null
}, read = readSize) {
  const sizes: Record<string, Dimensions> = {}
  let failed = 0
  for (const name of [...names, 'original']) {
    const original = name === 'original'
    const key = original ? row.url : row.variants?.[name]
    if (!key || (original ? row.width && row.height : row.dimensions?.[name]))
      continue
    const size = await read(key).catch(() => null)
    if (size)
      sizes[name] = size
    else
      failed++
  }
  return { sizes, failed }
}

export async function backfillImageDimensions(apply: boolean, report: (message: string) => void) {
  let total = 0
  let processed = 0
  let failed = 0
  let updated = 0
  for (const table of [tripImages, postMedia, highlights] as const) {
    const url = 'imageUrl' in table ? table.imageUrl : table.url
    const filter = table === tripImages
      ? and(eq(tripImages.mediaType, 'image'), ne(tripImages.placement, 'documents'))
      : table === postMedia ? eq(postMedia.type, 'image') : undefined
    const dimensions = sql<Record<string, Dimensions> | null>`${table.metadata}->'variantDimensions'`
    const missing = and(filter, or(
      sql`${table.width} is null or ${table.height} is null`,
      ...names.map(name => sql`${table.variants}->>${name}::text is not null and (${dimensions})->>${name}::text is null`),
    ))
    const name = getTableName(table)
    const [resultCount] = await measureDbQuery(name, 'select', async () =>
      db.select({ value: count() }).from(table).where(missing))
    total += resultCount.value
    report(`${name} rows=${resultCount.value}`)
    if (!apply || !resultCount.value)
      continue

    let cursor: string | undefined
    while (true) {
      const rows = await measureDbQuery(name, 'select', async () => db.select({
        id: table.id,
        url,
        variants: table.variants,
        width: table.width,
        height: table.height,
        dimensions,
      }).from(table).where(and(
        missing,
        cursor ? gt(table.id, cursor) : undefined,
      )).orderBy(table.id).limit(25))
      if (!rows.length)
        break
      for (const row of rows) {
        cursor = row.id
        const result = await collectMissingSizes(row)
        failed += result.failed
        const { original, ...variants } = result.sizes
        if (original || Object.keys(variants).length) {
          // Merge against the live JSON, preserving edits made during S3 reads.
          const changes = await measureDbQuery(name, 'update', async () => db.update(table).set({
            width: original ? sql`coalesce(${table.width}, ${original.width})` : undefined,
            height: original ? sql`coalesce(${table.height}, ${original.height})` : undefined,
            metadata: Object.keys(variants).length
              ? sql`jsonb_set(coalesce(nullif(${table.metadata}, 'null'::jsonb), '{}'::jsonb), '{variantDimensions}', ${JSON.stringify(variants)}::jsonb || coalesce(nullif(${dimensions}, 'null'::jsonb), '{}'::jsonb))`
              : undefined,
          }).where(and(eq(table.id, row.id), eq(url, row.url), sql`${table.variants} is not distinct from ${row.variants === null ? null : JSON.stringify(row.variants)}::jsonb`)))
          updated += changes.rowCount ?? 0
        }
        processed++
        await Bun.sleep(200)
      }
      report(`processed=${processed} updated=${updated} failedFiles=${failed}`)
    }
  }
  return { total, processed, updated, failed }
}
