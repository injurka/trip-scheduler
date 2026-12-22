import { pool } from 'db'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { backfillImageDimensions } from '../src/services/image-dimensions.service'

async function main() {
  const args = Bun.argv.slice(2)
  if (args.length > 1 || (args.length && !['--apply', '--dry-run'].includes(args[0]))) {
    console.error('Usage: bun run db:image-dimensions [--dry-run | --apply]')
    process.exitCode = 1
    return
  }
  const apply = args[0] === '--apply'
  // Keep the session lock outside the per-row updates so each change commits immediately.
  const client = apply ? await pool.connect() : null
  try {
    if (client) {
      const lock = await drizzle(client).execute<{ acquired: boolean }>(
        sql`select pg_try_advisory_lock(hashtext('trip-scheduler:image-dimensions')) as acquired`,
      )
      if (!lock.rows[0]?.acquired)
        throw new Error('Обработка уже запущена')
    }
    console.log(apply ? 'Обновление размеров' : 'Предпросмотр без записи и запросов в S3')
    const { total, processed, updated, failed } = await backfillImageDimensions(apply, console.log)
    console.log(`DONE candidates=${total} processed=${processed} updated=${updated} failedFiles=${failed}`)
    if (failed)
      process.exitCode = 2
  }
  finally {
    client?.release(true)
  }
}

main().catch((error) => {
  console.error('Ошибка обработки размеров', error instanceof Error ? error.message : 'unknown')
  process.exitCode = 1
}).finally(() => pool.end())
