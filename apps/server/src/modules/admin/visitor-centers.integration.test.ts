import { expect, it } from 'bun:test'
import { TransactionRollbackError } from 'drizzle-orm'

// Use a dedicated migrated test database, with a temporary catalog visible only in this transaction.
it.skipIf(!process.env.ADMIN_TEST_DATABASE_URL)('maps only unambiguous active city names in the reported country', async () => {
  process.env.DATABASE_URL = process.env.ADMIN_TEST_DATABASE_URL!
  const { db, pool } = await import('db')
  expect(pool.options.connectionString).toBe(process.env.ADMIN_TEST_DATABASE_URL)
  const { geoCatalogCountries, geoCatalogVersions, geoPlaceNames, geoPlaces } = await import('db/schema')
  const { visitorCenters } = await import('./visitor-centers')
  const { normalizeName } = await import('../geo/normalize-name')
  try {
    await db.transaction(async (tx) => {
      const version = crypto.randomUUID()
      const now = new Date()
      await tx.insert(geoCatalogVersions).values({
        id: version,
        manifest: {},
        checksum: 'test',
        importerVersion: 'test',
        downloadedAt: now,
        publishedAt: now,
        state: 'ready',
      })
      await tx.insert(geoCatalogCountries).values(['BR', 'PT'].map(code => ({
        code,
        sourceName: code,
        asciiName: code,
        geonamesId: crypto.randomUUID(),
      })))
      const base = {
        catalogVersion: version,
        countryCode: 'BR',
        primaryName: 'São Paulo',
        asciiName: 'Sao Paulo',
        featureCode: 'PPL',
        latitude: -23.55,
        longitude: -46.63,
      }
      const records = [
        base,
        { ...base, countryCode: 'PT', longitude: 0 },
        { ...base, retired: true },
        { ...base, sourcePresentInLatestSubset: false },
        { ...base, kind: 'area' as const },
        { ...base, catalogVersion: null },
        { ...base, primaryName: 'São Pedro', asciiName: 'Sao Pedro' },
        { ...base, primaryName: 'São Pedro', asciiName: 'Sao Pedro', latitude: -22.4 },
      ].map(place => ({ ...place, id: crypto.randomUUID(), sourceId: crypto.randomUUID() }))
      await tx.insert(geoPlaces).values(records)
      function alias(placeId: string, name: string, language = '', isHistorical = false) {
        const normalizedName = normalizeName(name)
        return { placeId, name, normalizedName, prefixKey: normalizedName, language, isHistorical, origin: 'geonames_alternate' as const }
      }
      await tx.insert(geoPlaceNames).values([
        ...records.map(place => alias(place.id, place.primaryName)),
        alias(records[0].id, 'Sao Paulo', 'en'),
        alias(records[0].id, 'Сан-Паулу', 'ru'),
        alias(records[0].id, 'Old name', 'en', true),
      ])
      const match = { lat: base.latitude, lng: base.longitude }
      expect(await visitorCenters(tx, [
        { countryCode: 'BR', city: '  SÃO-PAULO ' },
        { countryCode: 'BR', city: null },
        { countryCode: 'PT', city: 'Sao Paulo' },
        { countryCode: 'BR', city: 'сан паулу' },
        { countryCode: 'BR', city: 'São Pedro' },
        { countryCode: 'US', city: 'Sao Paulo' },
        { countryCode: 'BR', city: 'Old name' },
        { countryCode: 'BR', city: 'Sao Paulo' },
      ])).toEqual([match, null, { ...match, lng: 0 }, match, null, null, null, match])
      tx.rollback()
    })
  }
  catch (error) {
    if (!(error instanceof TransactionRollbackError))
      throw error
  }
  finally {
    await pool.end()
  }
})
