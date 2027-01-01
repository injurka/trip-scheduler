import { describe, expect, it } from 'bun:test'
import { extraPlaceNames } from './catalog-extras'
import { geoNamesPlaceId } from './geo-id'
import { normalizeName } from './normalize-name'

describe('Taiwan destination catalog', () => {
  const names = extraPlaceNames()

  it('has no duplicate keys after search normalization', () => {
    const keys = names.map(row => [row.placeId, row.language, row.normalizedName].join('|'))
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('matches Russian prefixes and alternate names with the same GeoNames identity', () => {
    for (const [sourceId, expected, queries] of [
      ['1678779', 'Цзянь', ['Дзянь', 'Цзянь', 'Jian', 'Ji\'an', '吉安']],
      ['1678716', 'Цзяоси', ['Цзяоси', 'Jiaoxi', '礁溪']],
      ['1676694', 'Фэньциху', ['Фэнц', 'Фэнцухи', 'Фэньциху', 'Fenqihu', 'Fenchihu', '奮起湖']],
      ['1679029', 'Алишань', ['Алишань', 'Alishan', '阿里山']],
      ['1672751', 'Сяолюцю', ['Сяол', 'Сяолюцю', 'Liuqiu', 'Lambai Island', 'Xiaoliuqiu', '小琉球']],
      ['1678836', 'Цзяи', ['Цзяи', 'Чиай', 'Chiayi', '嘉義']],
    ] as const) {
      const id = geoNamesPlaceId(sourceId)
      const preferred = names.filter(row => row.placeId === id && row.language === 'ru' && row.isPreferred)
      expect(preferred.map(row => row.name)).toEqual([expected])
      for (const query of queries) {
        const hits = names.filter(row => row.prefixKey.startsWith(normalizeName(query)))
        expect([...new Set(hits.map(hit => hit.placeId))]).toEqual([id])
      }
    }
  })
})
