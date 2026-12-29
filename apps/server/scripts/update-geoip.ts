import { mkdir, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { cityDatabase, geoIpPath } from '../src/modules/telemetry/geoip-db'

// DB-IP City Lite, CC BY 4.0. https://db-ip.com/db/download/ip-to-city-lite
async function download(month: string) {
  const url = `https://download.db-ip.com/free/dbip-city-lite-${month}.mmdb.gz`
  const response = await fetch(url, { signal: AbortSignal.timeout(240_000), redirect: 'error' })
  if (!response.ok)
    throw new Error(`DB-IP ${month} returned HTTP ${response.status}`)
  const data = gunzipSync(await response.arrayBuffer(), { maxOutputLength: 256 * 1024 * 1024 })
  const reader = cityDatabase(data)
  await mkdir(dirname(geoIpPath), { recursive: true })
  const temp = `${geoIpPath}.${process.pid}.tmp`
  await Bun.write(temp, data)
  await rename(temp, geoIpPath)
  console.info(`DB-IP City Lite ${month}, ${reader.metadata.nodeCount} nodes`)
}

// At the beginning of a month the new edition may not be available yet.
const now = new Date()
const edition = (offset: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1)).toISOString().slice(0, 7)
await download(edition(0)).catch(async (error) => {
  console.warn(error.message, 'Trying the previous month')
  await download(edition(-1))
})
