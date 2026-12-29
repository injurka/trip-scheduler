import type { CityResponse } from 'mmdb-lib'
import { join } from 'node:path'
import { Reader } from 'mmdb-lib'

export const geoIpPath = join(import.meta.dir, '../../../.cache/dbip-city-lite.mmdb')

export function cityDatabase(data: Buffer) {
  const reader = new Reader<CityResponse>(data)
  if (!/city/i.test(reader.metadata.databaseType) || reader.metadata.ipVersion !== 6)
    throw new Error('Expected a City MMDB with IPv4 and IPv6 records')
  return reader
}
