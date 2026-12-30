import type { ActivityPayload, ActivitySectionMetro, MetroRide } from '../types'
import { describe, expect, test } from 'bun:test'
import nagoya from '../../../metro-import/data/jp-nagoya.json'
import osaka from '../../../metro-import/data/jp-osaka.json'
import tokyo from '../../../metro-import/data/jp-tokyo.json'
import kaohsiung from '../../../metro-import/data/kaohsiung.json'
import busan from '../../../metro-import/data/kr-busan.json'
import daegu from '../../../metro-import/data/kr-daegu.json'
import daejeon from '../../../metro-import/data/kr-daejeon.json'
import gwangju from '../../../metro-import/data/kr-gwangju.json'
import incheon from '../../../metro-import/data/kr-incheon.json'
import seoul from '../../../metro-import/data/kr-seoul.json'
import kualaLumpur from '../../../metro-import/data/kuala-lumpur.json'
import moscow from '../../../metro-import/data/moscow.json'
import singapore from '../../../metro-import/data/singapore.json'
import taichung from '../../../metro-import/data/taichung.json'
import taipei from '../../../metro-import/data/taipei.json'
import { enrichActivityWithMediaAndLocation } from '../lib/enricher'
import { createMetroActivityResolver } from '../lib/metro-resolver'
import { parseActivitiesFromMarkdown } from '../parsers/activity'

const catalog = {
  listMetroSystems: async () => [{ id: taipei.id, city: taipei.city }],
  getMetroSystemDetails: async () => taipei,
}
function activity(overrides: Partial<MetroRide> = {}): ActivityPayload {
  return {
    title: 'Метро',
    startTime: '09:00',
    endTime: '09:30',
    tag: 'transport',
    sections: [{
      id: 'metro',
      type: 'metro',
      mode: 'free',
      systemId: null,
      rides: [{ id: 'ride', lineId: null, lineNumber: 'R', lineColor: '#123456', lineName: 'Tamsui–Xinyi Line', startStation: 'Dongmen (R07)', endStation: 'Chiang Kai-shek Memorial Hall (R08)', startStationId: null, endStationId: null, direction: 'Tamsui', stops: 99, ...overrides }],
    }],
  }
}
function metro(act: ActivityPayload): ActivitySectionMetro {
  return act.sections!.find(section => section.type === 'metro') as ActivitySectionMetro
}

describe('metro catalog resolution', () => {
  test('maps codes and aliases to canonical server IDs and recomputes stops/colors', async () => {
    const original = activity()
    const result = metro(await createMetroActivityResolver(catalog)(original, 'Тайбэй · Храм Луншань'))
    expect(result).toMatchObject({ mode: 'city', systemId: 'tw-taipei' })
    expect(result.rides[0]).toMatchObject({ id: 'ride', lineId: 'tw-taipei-r', startStationId: 'tw-taipei-r07', endStationId: 'tw-taipei-r08', stops: 1, lineColor: '#E3002C' })
    expect(metro(original).mode).toBe('free')
  })
  test('matches exact English or Chinese station names when no codes are given', async () => {
    const result = metro(await createMetroActivityResolver(catalog)(activity({ lineNumber: null, lineName: 'Tamsui-Xinyi Line', startStation: 'Dongmen', endStation: '中正紀念堂' }), 'Taipei'))
    expect(result.mode).toBe('city')
  })
  test('does not guess unknown cities, lines, stations or equal endpoints', async () => {
    const resolve = createMetroActivityResolver(catalog)
    expect(metro(await resolve(activity(), 'Гаосюн')).mode).toBe('free')
    for (const overrides of [{ lineNumber: 'Unknown' }, { endStation: 'Unknown' }, { endStation: 'R07' }, { endStation: 'R99' }, { startStation: 'R07 или R99' }])
      expect(metro(await resolve(activity(overrides), 'Тайбэй')).mode).toBe('free')
  })
  test('keeps the whole multi-ride block manual if one ride cannot be mapped', async () => {
    const original = activity()
    metro(original).rides.push({ ...metro(original).rides[0]!, id: 'unmatched', endStation: 'unknown' })
    expect(await createMetroActivityResolver(catalog)(original, 'Тайбэй')).toEqual(original)
  })
  test('resolves direction-specific orange branches without a false O21–O50 connection', async () => {
    const resolve = createMetroActivityResolver(catalog)
    const luzhou = metro(await resolve(activity({ lineNumber: 'O', startStation: 'O12', endStation: 'O50', direction: 'Luzhou' }), 'Тайбэй'))
    expect(luzhou.rides[0]).toMatchObject({ lineId: 'tw-taipei-o-luzhou', stops: 1 })
    expect(metro(await resolve(activity({ lineNumber: 'O', startStation: 'O01', endStation: 'O12', direction: '' }), 'Тайбэй')).mode).toBe('free')
    expect(metro(await resolve(activity({ lineNumber: 'O', startStation: 'O01', endStation: 'O12', direction: 'Luzhou' }), 'Тайбэй')).rides[0]!.lineId).toBe('tw-taipei-o-luzhou')
  })
  test('keeps existing city sections intact and rejects ambiguous cities', async () => {
    const a = activity()
    metro(a).mode = 'city'
    metro(a).systemId = 'preserved'
    expect(await createMetroActivityResolver(catalog)(a, 'Тайбэй')).toBe(a)
    const ambiguous = { ...catalog, listMetroSystems: async () => [{ id: 'one', city: 'City' }, { id: 'two', city: 'City' }] }
    expect(metro(await createMetroActivityResolver(ambiguous)(activity(), 'City')).mode).toBe('free')
  })
  test('caches successful requests for one run, and skips activities without metro', async () => {
    let systems = 0
    let details = 0
    const resolve = createMetroActivityResolver({
      listMetroSystems: async () => {
        systems++
        return catalog.listMetroSystems()
      },
      getMetroSystemDetails: async () => {
        details++
        return taipei
      },
    })
    await resolve({ title: 'Walk', startTime: '09:00', endTime: '10:00', tag: 'walk', sections: [] }, 'Тайбэй')
    expect(systems).toBe(0)
    await resolve(activity(), 'Тайбэй')
    await resolve(activity(), 'Тайбэй')
    expect([systems, details]).toEqual([1, 1])
    const warnings: string[] = []
    const failing = createMetroActivityResolver({ listMetroSystems: async () => {
      throw new Error('offline')
    }, getMetroSystemDetails: catalog.getMetroSystemDetails }, message => warnings.push(message))
    expect(await failing(activity(), 'Тайбэй')).toEqual(activity())
    await failing(activity(), 'Тайбэй')
    expect(warnings).toHaveLength(1)
  })
  test('a temporary catalog failure does not disable later days', async () => {
    let systems = 0
    let details = 0
    const resolve = createMetroActivityResolver({
      listMetroSystems: async () => {
        if (++systems === 1)
          throw new Error('offline')
        return catalog.listMetroSystems()
      },
      getMetroSystemDetails: async () => {
        if (++details === 1)
          throw new Error('offline')
        return taipei
      },
    })
    for (const mode of ['free', 'free', 'city', 'city'] as const)
      expect(metro(await resolve(activity(), 'Тайбэй')).mode).toBe(mode)
    expect([systems, details]).toEqual([2, 2])
  })
  test('uses the origin city from the activity on a travel day', async () => {
    const input = activity()
    input.sections!.push({ id: 'description', type: 'description', text: 'Walk to Dongmen, Taipei' })
    const result = await enrichActivityWithMediaAndLocation(input, new Map(), null, null, new Map(), new Map(), {
      uploadImages: false,
      geocode: false,
      multiCity: true,
      metroCityContext: 'Flight to Penang',
      resolveMetro: createMetroActivityResolver(catalog),
    })
    expect(metro(result).mode).toBe('city')
  })
  test('enrichment resolves metro even when the activity has no description', async () => {
    const result = await enrichActivityWithMediaAndLocation(activity(), new Map(), null, null, new Map(), new Map(), { uploadImages: false, geocode: false, locationContext: 'Тайбэй', resolveMetro: createMetroActivityResolver(catalog) })
    expect(metro(result).mode).toBe('city')
  })
  test('Markdown transport goes through parsing and enrichment with stable ride IDs', async () => {
    const markdown = '* **09:00 - 09:30** — Метро:\n```transport\ntype: metro\nroutes:\n  - from: "Ximen (G12)"\n    to: "Beimen (G13)"\n    line: "Songshan–Xindian Line"\n    code: G\n```'
    const parsed = parseActivitiesFromMarkdown(markdown)[0]!
    const result = await enrichActivityWithMediaAndLocation(parsed, new Map(), null, null, new Map(), new Map(), { uploadImages: false, geocode: false, metroCityContext: 'Тайбэй', resolveMetro: createMetroActivityResolver(catalog) })
    expect(metro(result).rides[0]).toMatchObject({ id: metro(parsed).rides[0]!.id, lineId: 'tw-taipei-g', stops: 1 })
  })
})

describe('Moscow Circle Line', () => {
  const resolve = createMetroActivityResolver({
    listMetroSystems: async () => [moscow],
    getMetroSystemDetails: async () => moscow,
  })
  const ring = { lineNumber: '5', startStation: 'Комсомольская', endStation: 'Павелецкая', direction: 'Курская', stops: 3 }

  test('links the entire transfer when the direction names the next station', async () => {
    const original = activity(ring)
    metro(original).rides.push({ ...metro(original).rides[0]!, id: 'green', lineNumber: '2', startStation: 'Павелецкая', endStation: 'Домодедовская', direction: 'Алма-Атинская', stops: 8 })
    const result = metro(await resolve(original, 'Москва'))
    expect(result).toMatchObject({ mode: 'city', systemId: moscow.id })
    expect(result.rides).toMatchObject([
      { lineId: 'ru-moscow-5', lineColor: '#915133', direction: 'по кольцу через ст. «Курская»', stops: 3 },
      { lineId: 'ru-moscow-2', lineColor: '#4FB04F', stops: 8 },
    ])
  })

  test('checks the next station in reverse order too', async () => {
    for (const [startStation, direction] of [['Павелецкая', 'Таганская'], ['Белорусская', 'Новослободская']] as const) {
      const result = metro(await resolve(activity({ ...ring, startStation, endStation: 'Комсомольская', direction }), 'Москва'))
      expect(result.rides[0]).toMatchObject({ lineId: 'ru-moscow-5', direction: `по кольцу через ст. «${direction}»`, stops: 3 })
    }
  })

  test('rejects the opposite direction, a later station, an unknown station or a wrong stop count', async () => {
    for (const overrides of [{ direction: 'Проспект Мира' }, { direction: 'Таганская' }, { direction: 'Неизвестная' }, { stops: 4 }])
      expect(metro(await resolve(activity({ ...ring, ...overrides }), 'Москва')).mode).toBe('free')
  })
})

describe('South Korean catalogs', () => {
  const catalogs = [seoul, incheon, busan, daegu, daejeon, gwangju]
  const resolve = createMetroActivityResolver({
    listMetroSystems: async () => catalogs.map(({ id, city }) => ({ id, city })),
    getMetroSystemDetails: async id => catalogs.find(catalog => catalog.id === id)!,
  })

  test('matches both Busan Line 1 trips from Markdown, including on a Seoul–Busan travel day', async () => {
    for (const [from, to, stops, direction] of [
      ['Seomyeon (119)', 'Toseong (109)', 10, 'Dadaepo Beach'],
      ['Nampo (111)', 'Seomyeon (119)', 8, 'Nopo'],
    ] as const) {
      const markdown = `* **09:00 - 10:00** — Метро:
\`\`\`transport
type: metro
showMap: true
routes:
  - from: "${from}"
    to: "${to}"
    line: "Line 1"
    code: "1"
    direction: "${direction}"
\`\`\``
      const result = metro(await resolve(parseActivitiesFromMarkdown(markdown)[0]!, 'Сеул → Пусан'))
      expect(result).toMatchObject({ mode: 'city', systemId: 'kr-busan', showMap: true })
      expect(result.rides[0]).toMatchObject({ lineId: 'kr-busan-line-1', lineColor: '#F06A00', stops })
      expect(result.rides[0]!.direction).toContain(direction)
    }
  })

  test('uses the second Seomyeon code and transfers at Sasang for the airport', async () => {
    const original = activity({ lineNumber: '2', startStation: 'Seomyeon (219)', endStation: 'Sasang (227)' })
    metro(original).rides.push({ ...metro(original).rides[0]!, id: 'airport', lineNumber: 'BGL', startStation: '사상역', endStation: 'Gimhae International Airport' })
    expect(metro(await resolve(original, 'Busan · Кимхэ')).rides).toMatchObject([
      { startStationId: 'kr-busan-119', endStationId: 'kr-busan-227', stops: 8 },
      { startStationId: 'kr-busan-227', endStationId: 'kr-busan-4', stops: 3 },
    ])
  })

  test('resolves only the planned arc of Seoul Line 2 and keeps branch numbers distinct', async () => {
    const ride = { lineNumber: '2', startStation: 'Euljiro 1-ga (202)', endStation: 'Seongsu (211)', direction: 'Euljiro 3-ga → Wangsimni', stops: 9 }
    expect(metro(await resolve(activity(ride), 'Сеул')).rides[0]).toMatchObject({ lineId: 'kr-seoul-line-2', stops: 9 })
    for (const overrides of [{ stops: 10 }, { direction: 'Wangsimni → Euljiro 3-ga' }, { direction: 'City Hall → Chungjeongno' }])
      expect(metro(await resolve(activity({ ...ride, ...overrides }), 'Seoul')).mode).toBe('free')
    const branch = metro(await resolve(activity({ lineNumber: '2', startStation: '211-4', endStation: '211' }), '서울특별시'))
    expect(branch.rides[0]).toMatchObject({ lineId: 'kr-seoul-line-2-seongsu', stops: 4 })
  })

  test('matches the common track of Seoul Line 5 only when the waypoints are in order', async () => {
    const original = activity({ lineNumber: 'K', startStation: 'Seoul Forest (K211)', endStation: 'Wangsimni (K210)' })
    metro(original).rides.push({ ...metro(original).rides[0]!, id: 'next', lineNumber: '5', startStation: 'Wangsimni (540)', endStation: 'Gwangnaru (546)', direction: 'Majang → Gangdong' })
    expect(metro(await resolve(original, 'Seoul')).rides).toMatchObject([
      { endStationId: 'kr-seoul-208', stops: 1 },
      { startStationId: 'kr-seoul-208', stops: 6 },
    ])
    metro(original).rides[1]!.direction = 'Gangdong → Majang'
    expect(metro(await resolve(original, 'Seoul')).mode).toBe('free')
  })

  test('does not silently substitute stations or join disconnected services', async () => {
    for (const [city, lineNumber, startStation, endStation] of [
      ['Пусан', '1', 'Nampo (109)', '119'],
      ['Сеул', '1', 'Busan Station (113)', 'Seomyeon (119)'],
      ['Сеул', '5', 'P549', '549'],
      ['서울', 'GTX-A', 'X106', 'X108'],
      ['Чеджу', '1', '109', '119'],
    ] as const)
      expect(metro(await resolve(activity({ lineNumber, startStation, endStation, direction: '' }), city)).mode).toBe('free')
  })

  test('selects the right network for other cities and regional lines', async () => {
    for (const [city, lineNumber, startStation, endStation, systemId, stops] of [
      ['인천광역시', 'I1', 'I107', 'I124', 'kr-incheon', 17],
      ['Инчхон', 'AREX', 'A11', 'A10', 'kr-seoul', 1],
      ['Daegu', '2', '230', 'Yeungnam University', 'kr-daegu', 14],
      ['Тэджон', '1', 'Daejeon Station', 'Banseok', 'kr-daejeon', 18],
      ['광주', '1', '공항', '117', 'kr-gwangju', 2],
      ['Ульсан', 'DH', 'K110', 'K132', 'kr-busan', 22],
      ['Gimpo', 'G', 'G100', 'G109', 'kr-seoul', 9],
      ['용인시', 'Y', 'Y110', 'Y124', 'kr-seoul', 14],
      ['Uijeongbu', 'U', 'U110', 'U126', 'kr-seoul', 15],
    ] as const) {
      const result = metro(await resolve(activity({ lineNumber, startStation, endStation, direction: '' }), city))
      expect(result).toMatchObject({ mode: 'city', systemId, rides: [{ stops }] })
    }
  })
})

describe('Japan catalogs', () => {
  const catalogs = [nagoya, osaka, tokyo]
  const resolve = createMetroActivityResolver({
    listMetroSystems: async () => catalogs.map(({ id, city }) => ({ id, city })),
    getMetroSystemDetails: async id => catalogs.find(catalog => catalog.id === id)!,
  })

  test('links Marunouchi and Ginza via a shared station using Japanese names and station codes', async () => {
    const original = activity({ lineNumber: 'M', startStation: 'Nishi-Shinjuku (M-07)', endStation: 'Akasaka-mitsuke (M 13)' })
    metro(original).rides.push({ ...metro(original).rides[0]!, id: 'ginza', lineNumber: 'G', startStation: '赤坂見附 (Ｇ０５)', endStation: '浅草' })

    const result = metro(await resolve(original, '東京都'))
    expect(result.systemId).toBe('jp-tokyo')
    expect(result.rides).toMatchObject([
      { lineId: 'jp-tokyo-line-m', endStationId: 'jp-tokyo-akasaka-mitsuke', stops: 6 },
      { lineId: 'jp-tokyo-line-g', startStationId: 'jp-tokyo-akasaka-mitsuke', stops: 14 },
    ])
  })

  test('selects the city when routes use the same station codes', async () => {
    const result = metro(await resolve(activity({ lineNumber: 'M', startStation: 'M13', endStation: 'M20' }), 'Osaka'))
    expect(result.systemId).toBe('jp-osaka')
    expect(result.rides[0]).toMatchObject({ startStationId: 'jp-osaka-shin-osaka', endStationId: 'jp-osaka-namba', stops: 7 })
  })

  test('includes the Marunouchi branch and closes the Meijo loop', async () => {
    const branch = metro(await resolve(activity({ lineNumber: 'Mb', startStation: 'Mb-03', endStation: 'M08' }), 'Tokyo'))
    expect(branch.rides[0]).toMatchObject({ lineId: 'jp-tokyo-line-mb', stops: 5 })
    const loop = metro(await resolve(activity({ lineNumber: 'M', startStation: 'M28', endStation: 'M01', direction: '' }), '名古屋'))
    expect(loop.rides[0]).toMatchObject({ lineId: 'jp-nagoya-line-m', stops: 1 })
  })
})

describe('Kaohsiung and Taichung catalogs', () => {
  const catalog = {
    listMetroSystems: async () => [kaohsiung, taichung].map(({ id, city }) => ({ id, city })),
    getMetroSystemDetails: async (id: string) => id === kaohsiung.id ? kaohsiung : taichung,
  }
  test('maps Kaohsiung station codes and the former Sizihwan name', async () => {
    const result = metro(await createMetroActivityResolver(catalog)(activity({ lineNumber: 'O', startStation: 'Sizihwan (O1)', endStation: 'Formosa Boulevard (O5)' }), 'Kaohsiung'))
    expect(result).toMatchObject({ mode: 'city', systemId: 'tw-kaohsiung' })
    expect(result.rides[0]).toMatchObject({ lineId: 'tw-kaohsiung-o', startStationId: 'tw-kaohsiung-o1', endStationId: 'tw-kaohsiung-o5', stops: 3 })
  })
  test('maps both passenger numeric codes and official source G codes in Taichung', async () => {
    const resolve = createMetroActivityResolver(catalog)
    const numeric = metro(await resolve(activity({ lineNumber: 'G', startStation: 'Wenhua Senior High School (108)', endStation: 'Daqing (115)' }), 'Тайчжун'))
    expect(numeric).toMatchObject({ mode: 'city', systemId: 'tw-taichung' })
    expect(numeric.rides[0]).toMatchObject({ startStationId: 'tw-taichung-108', endStationId: 'tw-taichung-115', stops: 7 })
    const sourceCodes = metro(await resolve(activity({ lineNumber: 'G', startStation: 'G8', endStation: 'G13' }), '臺中'))
    expect(sourceCodes.rides[0]).toMatchObject({ startStationId: 'tw-taichung-108', endStationId: 'tw-taichung-115', stops: 7 })
  })
  test('keeps contradictory names/codes manual instead of choosing Taichung City Hall', async () => {
    const resolve = createMetroActivityResolver(catalog)
    for (const station of ['Daqing (110)', 'Nantun (110)']) {
      const result = metro(await resolve(activity({ lineNumber: 'G', startStation: station, endStation: 'Wenhua Senior High School (108)' }), 'Тайчжун'))
      expect(result.mode).toBe('free')
    }
  })
  test('crosses the Circular Light Rail boundary in one stop', async () => {
    const result = metro(await createMetroActivityResolver(catalog)(activity({ lineNumber: 'C', startStation: 'C37', endStation: 'C1', direction: '' }), '高雄'))
    expect(result.rides[0]).toMatchObject({ lineId: 'tw-kaohsiung-c', stops: 1 })
    expect(result.rides[0]!.direction).toContain('по кольцу')
    const explicit = metro(await createMetroActivityResolver(catalog)(activity({ lineNumber: 'C', startStation: 'C37', endStation: 'C1', direction: 'counterclockwise' }), '高雄'))
    expect(explicit.mode).toBe('free')
  })
})

describe('Singapore catalog', () => {
  const catalog = {
    listMetroSystems: async () => [{ id: singapore.id, city: singapore.city }],
    getMetroSystemDetails: async () => singapore,
  }

  test('connects the Changi Airport branch to the Downtown Line at Expo', async () => {
    const original = activity({ lineNumber: 'CG', startStation: 'CG2', endStation: 'CG1', direction: '' })
    metro(original).rides.push({ ...metro(original).rides[0]!, id: 'downtown', lineNumber: 'DT', startStation: 'DT35', endStation: 'DT22' })

    const result = metro(await createMetroActivityResolver(catalog)(original, 'Singapore · Changi Airport'))
    expect(result).toMatchObject({ mode: 'city', systemId: 'sg-singapore' })
    expect(result.rides).toMatchObject([
      { lineId: 'sg-singapore-line-cg', endStationId: 'sg-singapore-expo', stops: 1 },
      { lineId: 'sg-singapore-line-dt', startStationId: 'sg-singapore-expo', stops: 13 },
    ])
  })

  test('uses the shared Sungei Bedok terminus on both extended lines', async () => {
    const resolve = createMetroActivityResolver(catalog)
    for (const [lineNumber, startStation, endStation] of [['DT', 'DT35', 'DT37'], ['TE', 'TE29', 'TE31']] as const) {
      const ride = { lineNumber, startStation, endStation, direction: 'Sungei Bedok', stops: 2 }
      expect(metro(await resolve(activity(ride), 'Singapore')).rides[0]).toMatchObject({
        endStationId: 'sg-singapore-sungei-bedok',
        direction: 'в сторону ст. «Sungei Bedok (DT37 / TE31)»',
        stops: 2,
      })
    }
  })

  test('resolves a planned Singapore loop only when direction and stops agree', async () => {
    const resolve = createMetroActivityResolver(catalog)
    const ride = { lineNumber: 'CC', startStation: 'CC5', endStation: 'CC29', direction: 'Clockwise Loop', stops: 7 }
    expect(metro(await resolve(activity(ride), 'Сингапур')).rides[0]).toMatchObject({ lineId: 'sg-singapore-line-cc', stops: 7 })
    expect(metro(await resolve(activity({ ...ride, direction: 'Anticlockwise Loop' }), 'Сингапур')).mode).toBe('free')
    expect(metro(await resolve(activity({ ...ride, stops: 8 }), 'Сингапур')).mode).toBe('free')
  })

  test('closes the Circle Line between Bayfront and Promenade', async () => {
    const original = activity({ lineNumber: 'CC', startStation: 'CC34', endStation: 'CC4', direction: '' })
    const result = metro(await createMetroActivityResolver(catalog)(original, 'Сингапур'))
    expect(result.rides[0]).toMatchObject({ lineId: 'sg-singapore-line-cc', stops: 1 })
  })
})

describe('Kuala Lumpur catalog', () => {
  const catalog = {
    listMetroSystems: async () => [{ id: kualaLumpur.id, city: kualaLumpur.city }],
    getMetroSystemDetails: async () => kualaLumpur,
  }

  test('matches letter codes in Markdown and connects Kajang and Putrajaya at TRX', async () => {
    const markdown = '* **09:00 - 10:00** — Метро:\n```transport\ntype: metro\nroutes:\n  - from: "Muzium Negara"\n    to: "Tun Razak Exchange (TRX)"\n    line: "Kajang Line"\n    code: "KG"\n  - from: "Tun Razak Exchange (TRX)"\n    to: "Putrajaya Sentral"\n    line: "Putrajaya Line"\n    code: "PY"\n```'
    const parsed = parseActivitiesFromMarkdown(markdown)[0]!
    const result = metro(await createMetroActivityResolver(catalog)(parsed, 'Kuala Lumpur · Putrajaya'))

    expect(result).toMatchObject({ mode: 'city', systemId: 'my-kuala-lumpur' })
    expect(result.rides).toMatchObject([
      { lineNumber: '9', startStationId: 'my-kuala-lumpur-kg15', endStationId: 'my-kuala-lumpur-kg20', stops: 4 },
      { lineNumber: '12', startStationId: 'my-kuala-lumpur-kg20', endStationId: 'my-kuala-lumpur-py41', stops: 14 },
    ])
  })

  test('matches the official Shah Alam line number and counts operating stops', async () => {
    const original = activity({ lineNumber: '11', startStation: 'SA03', endStation: 'SA05', direction: '' })
    const result = metro(await createMetroActivityResolver(catalog)(original, 'Куала-Лумпур'))
    expect(result.rides[0]).toMatchObject({ lineId: 'my-kuala-lumpur-line-shah-alam', stops: 1 })
  })
})
