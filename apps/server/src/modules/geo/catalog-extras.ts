import type { db } from 'db'
import { geoCatalogCountries, geoCatalogVersions, geoPlaceNames, geoPlaces } from 'db/schema'
import { desc, eq, sql } from 'drizzle-orm'
import { geoNamesPlaceId } from './geo-id'
import { normalizeName } from './normalize-name'

// GeoNames TW extract (CC BY 4.0), https://download.geonames.org/export/dump/TW.zip.
// Keep the original GeoNames identity even if a place later enters cities500.
// Preferred Russian labels and additional spellings are maintained by the app.
const taiwan = [
  {
    sourceId: '1678779',
    primaryName: 'Chi-an',
    regionName: 'Хуалянь',
    admin2Code: 'HUA',
    latitude: 23.97417,
    longitude: 121.56583,
    featureCode: 'PPL',
    kind: 'settlement',
    ru: 'Цзянь',
    aliases: ['Дзянь', 'Цзиань', 'Джиан', 'Цзиан', 'Ji’an', 'Jian', 'Jian Township', '吉安', '吉安鄉'],
  },
  {
    sourceId: '1678716',
    primaryName: 'Jiaoxi',
    regionName: 'Илань',
    admin2Code: 'ILA',
    latitude: 24.82444,
    longitude: 121.77,
    featureCode: 'PPL',
    kind: 'settlement',
    ru: 'Цзяоси',
    aliases: ['Дзяоси', 'Jiaosi', 'Chiao-hsi', '礁溪', '礁溪鄉'],
  },
  {
    sourceId: '1676694',
    primaryName: 'Fenqihu',
    regionName: 'Цзяи',
    admin2Code: 'CYQ',
    latitude: 23.50417,
    longitude: 120.69472,
    featureCode: 'PPL',
    kind: 'settlement',
    ru: 'Фэньциху',
    aliases: ['Фэнциху', 'Фэнцухи', 'Фэньцухи', 'Фенциху', 'Фэньчиху', 'Fenchihu', 'Fencihu', 'Fen-chi-hu', '奮起湖', '奋起湖'],
  },
  {
    sourceId: '1679029',
    primaryName: 'Alishan',
    regionName: 'Цзяи',
    admin2Code: 'CYQ',
    latitude: 23.51528,
    longitude: 120.81028,
    featureCode: 'PPL',
    kind: 'settlement',
    population: 500,
    ru: 'Алишань',
    aliases: ['Алишан', 'Али-шань', 'A-li-shan', '阿里山'],
  },
  {
    sourceId: '1672751',
    primaryName: 'Liuqiu Yu',
    regionName: 'Пиндун',
    admin2Code: 'PIF',
    latitude: 22.34045,
    longitude: 120.37151,
    featureCode: 'ISL',
    kind: 'island',
    ru: 'Сяолюцю',
    aliases: ['Остров Сяолюцю', 'Сяолюцю остров', 'Сяо Люцю', 'Люцю', 'Ламбай', 'Xiaoliuqiu', 'Xiao Liu Qiu', 'Liuqiu', 'Liuqiu Island', 'Little Liuqiu', 'Lambai Island', 'Lambay Island', 'Liouciou', '小琉球', '琉球嶼'],
  },
  {
    sourceId: '1678836',
    primaryName: 'Chiayi City',
    regionName: 'Цзяи',
    admin2Code: 'CYI',
    latitude: 23.47917,
    longitude: 120.44889,
    featureCode: 'PPLA2',
    kind: 'settlement',
    population: 263188,
    ru: 'Цзяи',
    aliases: ['Чиай', 'Chiayi', 'Jiayi', '嘉義', '嘉義市'],
  },
] as const

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

export function extraPlaceNames() {
  return taiwan.flatMap(place => [place.ru, place.primaryName, ...place.aliases].map((name) => {
    const normalizedName = normalizeName(name)
    return {
      placeId: geoNamesPlaceId(place.sourceId),
      name,
      language: /\p{Script=Cyrillic}/u.test(name) ? 'ru' : '',
      normalizedName,
      prefixKey: normalizedName,
      isPreferred: name === place.ru || name === place.primaryName,
      origin: 'app_override' as const,
    }
  }))
}

// Caller holds the catalog import lock. Existing current GeoNames rows take
// precedence over the snapshot, and retired entries stay retired.
export async function applyCatalogExtras(tx: Transaction, version: string) {
  const [country] = await tx.select({ code: geoCatalogCountries.code }).from(geoCatalogCountries).where(eq(geoCatalogCountries.code, 'TW'))
  if (!country)
    return

  await tx.insert(geoPlaces).values(taiwan.map(({ ru, aliases, ...place }) => ({
    ...place,
    id: geoNamesPlaceId(place.sourceId),
    asciiName: place.primaryName,
    countryCode: country.code,
    timezone: 'Asia/Taipei',
    admin1Code: '04',
    catalogVersion: version,
  }))).onConflictDoUpdate({
    target: [geoPlaces.source, geoPlaces.sourceId],
    set: { catalogVersion: version, sourcePresentInLatestSubset: true, updatedAt: new Date() },
    setWhere: sql`NOT geo_places.retired AND (NOT geo_places.source_present_in_latest_subset OR geo_places.catalog_version IS DISTINCT FROM excluded.catalog_version)`,
  })

  await tx.insert(geoPlaceNames).values(extraPlaceNames().map(name => ({ ...name, catalogVersion: version }))).onConflictDoUpdate({
    target: [geoPlaceNames.placeId, geoPlaceNames.language, geoPlaceNames.normalizedName],
    set: { catalogVersion: version, origin: 'app_override', isPreferred: true },
    setWhere: sql`excluded.is_preferred AND geo_place_names.origin <> 'app_override'`,
  })
}

export async function ensureCatalogExtras(database: typeof db) {
  await database.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('trip-scheduler-geo-catalog-import'))`)
    const [version] = await tx.select({ id: geoCatalogVersions.id }).from(geoCatalogVersions).where(eq(geoCatalogVersions.state, 'ready')).orderBy(desc(geoCatalogVersions.publishedAt)).limit(1)
    if (version)
      await applyCatalogExtras(tx, version.id)
  })
}
