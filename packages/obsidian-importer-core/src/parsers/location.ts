export function extractCoordinatesFromUrl(url: string): [number, number] | undefined {
  try {
    const decoded = decodeURIComponent(url)

    // Google Maps place data !3d<lat>!4d<lon>
    const gPlaceMatch = decoded.match(/!3d([-\d.]+)!4d([-\d.]+)/i)
    if (gPlaceMatch) {
      const lat = Number.parseFloat(gPlaceMatch[1])
      const lon = Number.parseFloat(gPlaceMatch[2])
      if (!Number.isNaN(lon) && !Number.isNaN(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
        return [lon, lat]
      }
    }

    // Google Maps embed protobuf !2d<lon>!3d<lat>
    const pbMatch = decoded.match(/!2d([-\d.]+)!3d([-\d.]+)/i)
    if (pbMatch) {
      const lon = Number.parseFloat(pbMatch[1])
      const lat = Number.parseFloat(pbMatch[2])
      if (!Number.isNaN(lon) && !Number.isNaN(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
        return [lon, lat]
      }
    }

    // Yandex vs Apple ll
    const isApple = /maps\.apple\.com/i.test(decoded)
    const llMatch = decoded.match(/[?&](?:ll|pt)=([-\d.]+)[,%2C\s]+([-\d.]+)/i)
    if (llMatch) {
      const v1 = Number.parseFloat(llMatch[1])
      const v2 = Number.parseFloat(llMatch[2])
      if (!Number.isNaN(v1) && !Number.isNaN(v2)) {
        // Apple Maps ll is lat,lon; Yandex ll is lon,lat
        const lon = isApple ? v2 : v1
        const lat = isApple ? v1 : v2
        if (Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
          return [lon, lat]
        }
      }
    }

    // Google Maps / OSM / 2GIS @lat,lon
    const atMatch = decoded.match(/@([-\d.]+)[,%2C\s]+([-\d.]+)/)
    if (atMatch) {
      const lat = Number.parseFloat(atMatch[1])
      const lon = Number.parseFloat(atMatch[2])
      if (!Number.isNaN(lon) && !Number.isNaN(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
        return [lon, lat]
      }
    }

    // Google Maps q=lat,lon (или query=lat,lon), q=loc:lat,lon
    const googleQ = decoded.match(/[?&](?:q|query)=(?:loc:)?([-\d.]+)[,%2C\s]+([-\d.]+)/i)
    if (googleQ) {
      const lat = Number.parseFloat(googleQ[1])
      const lon = Number.parseFloat(googleQ[2])
      if (!Number.isNaN(lon) && !Number.isNaN(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
        return [lon, lat]
      }
    }

    // Google Maps daddr / saddr / destination / origin: lat,lon
    const destMatch = decoded.match(/[?&](?:daddr|saddr|destination|origin)=([-\d.]+)[,%2C\s]+([-\d.]+)/i)
    if (destMatch) {
      const lat = Number.parseFloat(destMatch[1])
      const lon = Number.parseFloat(destMatch[2])
      if (!Number.isNaN(lon) && !Number.isNaN(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
        return [lon, lat]
      }
    }

    // Google Maps /search/lat,lon or /maps/dir/lat,lon
    const pathCoordsMatch = decoded.match(/(?:\/search\/|\/dir\/)(?:[^/]+\/)*([-\d.]+)[,%2C\s]+([-\d.]+)/i)
    if (pathCoordsMatch) {
      const lat = Number.parseFloat(pathCoordsMatch[1])
      const lon = Number.parseFloat(pathCoordsMatch[2])
      if (!Number.isNaN(lon) && !Number.isNaN(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
        return [lon, lat]
      }
    }

    // OpenStreetMap mlat=lat&mlon=lon or #map=zoom/lat/lon
    const osmMlat = decoded.match(/[?&]mlat=([-\d.]+)[&]mlon=([-\d.]+)/i)
    if (osmMlat) {
      const lat = Number.parseFloat(osmMlat[1])
      const lon = Number.parseFloat(osmMlat[2])
      if (!Number.isNaN(lon) && !Number.isNaN(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
        return [lon, lat]
      }
    }

    const osmHash = decoded.match(/#map=\d+\/([-\d.]+)\/([-\d.]+)/i)
    if (osmHash) {
      const lat = Number.parseFloat(osmHash[1])
      const lon = Number.parseFloat(osmHash[2])
      if (!Number.isNaN(lon) && !Number.isNaN(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
        return [lon, lat]
      }
    }
  }
  catch {
    // ignore decoding errors
  }
  return undefined
}

export function extractAllCoordinatesFromUrl(url: string): Array<[number, number]> {
  try {
    const decoded = decodeURIComponent(url)
    const results: Array<[number, number]> = []

    // 1. Google Maps /dir/... keeps waypoints in path order. A waypoint may
    // be encoded directly as lat,lon or as a place name whose exact
    // coordinate is stored in the data payload as !1d<lon>!2d<lat>.
    // Reading the first generic coordinate from the URL is unsafe here: the
    // @lat,lon value is only the camera center, while !3d/!4d may describe a
    // single selected place rather than the ordered route endpoints.
    const dirSegments = decoded.match(/\/dir\/([^?#]+)/i)
    if (dirSegments) {
      const parts = dirSegments[1]
        .split('/')
        .map(part => part.trim())
        .filter(part => part && !part.startsWith('@') && !/^(?:am|data)=/i.test(part))
      const payloadCoordinates = [...decoded.matchAll(/!1d([-\d.]+)!2d([-\d.]+)/gi)]
        .map((match): [number, number] => [Number.parseFloat(match[1]), Number.parseFloat(match[2])])
        .filter(([lon, lat]) => !Number.isNaN(lon) && !Number.isNaN(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90)
      let payloadIndex = 0

      for (const part of parts) {
        const coordMatch = part.match(/^([-\d.]+)[,%2C\s]+([-\d.]+)$/)
        if (coordMatch) {
          const lat = Number.parseFloat(coordMatch[1])
          const lon = Number.parseFloat(coordMatch[2])
          if (!Number.isNaN(lon) && !Number.isNaN(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90) {
            results.push([lon, lat])
          }
        }
        else if (payloadCoordinates[payloadIndex]) {
          results.push(payloadCoordinates[payloadIndex])
          payloadIndex++
        }
      }
      if (results.length === parts.length && results.length > 0)
        return results
    }

    // 2. saddr and daddr in query
    const saddrMatch = decoded.match(/[?&]saddr=([-\d.]+)[,%2C\s]+([-\d.]+)/i)
    const daddrMatch = decoded.match(/[?&]daddr=([-\d.]+)[,%2C\s]+([-\d.]+)/i)
    if (saddrMatch && daddrMatch) {
      const sLat = Number.parseFloat(saddrMatch[1])
      const sLon = Number.parseFloat(saddrMatch[2])
      const dLat = Number.parseFloat(daddrMatch[1])
      const dLon = Number.parseFloat(daddrMatch[2])
      if (!Number.isNaN(sLon) && !Number.isNaN(sLat) && !Number.isNaN(dLon) && !Number.isNaN(dLat)) {
        return [[sLon, sLat], [dLon, dLat]]
      }
    }

    const single = extractCoordinatesFromUrl(url)
    if (single)
      return [single]
  }
  catch {
    // ignore decoding errors
  }
  return []
}

/**
 * Извлекает текстовые названия промежуточных точек (вейпоинтов) из ссылок Google Maps
 * вида /dir/Place1/Place2/... или origin=...&destination=...
 */
function parseCoordinatePair(value: string): [number, number] | undefined {
  const match = value.trim().match(/^([-+]?\d+(?:\.\d+)?)\s*[, ]\s*([-+]?\d+(?:\.\d+)?)$/)
  if (!match)
    return undefined
  const lat = Number.parseFloat(match[1])
  const lon = Number.parseFloat(match[2])
  if (Number.isNaN(lat) || Number.isNaN(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
    return undefined
  return [lon, lat]
}

export function extractRouteEndpointsFromUrl(url: string): Array<{ name?: string, coords?: [number, number] }> | undefined {
  try {
    const decoded = decodeURIComponent(url)
    const parsePair = (rawFirst: string, rawSecond: string): Array<{ name?: string, coords?: [number, number] }> => {
      const values = [rawFirst, rawSecond].map((value) => {
        const clean = value.replace(/\+/g, ' ').trim()
        const coords = parseCoordinatePair(clean.replace(/^loc:/i, ''))
        return coords ? { coords } : { name: clean }
      })
      return values
    }
    const originMatch = decoded.match(/[?&]origin=([^&]+)/i)
    const destMatch = decoded.match(/[?&]destination=([^&]+)/i)
    if (originMatch && destMatch)
      return parsePair(originMatch[1], destMatch[1])
    const saddrMatch = decoded.match(/[?&]saddr=([^&]+)/i)
    const daddrMatch = decoded.match(/[?&]daddr=([^&]+)/i)
    if (saddrMatch && daddrMatch)
      return parsePair(saddrMatch[1], daddrMatch[1])
  }
  catch {
    // ignore
  }
  return undefined
}

export function extractNamedWaypointsFromUrl(url: string): string[] {
  try {
    const decoded = decodeURIComponent(url)

    // 1. Google Maps /dir/Place1/Place2/...
    const dirSegments = decoded.match(/\/dir\/([^?#]+)/i)
    if (dirSegments) {
      const parts = dirSegments[1].split('/')
      const results: string[] = []
      for (const part of parts) {
        const trimmed = part.trim()
        if (!trimmed || /^(?:am|data)=/i.test(trimmed) || /^!/i.test(trimmed) || /^@/i.test(trimmed) || /^[-\d.,\s]+$/.test(trimmed))
          continue
        const cleaned = trimmed.replace(/\+/g, ' ').trim()
        if (cleaned)
          results.push(cleaned)
      }
      if (results.length > 1)
        return results
    }

    // 2. origin and destination query parameters
    const originMatch = decoded.match(/[?&]origin=([^&]+)/i)
    const destMatch = decoded.match(/[?&]destination=([^&]+)/i)
    if (originMatch && destMatch) {
      const orig = originMatch[1].replace(/\+/g, ' ').trim()
      const dest = destMatch[1].replace(/\+/g, ' ').trim()
      if (orig && dest)
        return [orig, dest]
    }

    // 3. saddr and daddr non-coordinate place names
    const saddrMatch = decoded.match(/[?&]saddr=([^&]+)/i)
    const daddrMatch = decoded.match(/[?&]daddr=([^&]+)/i)
    if (saddrMatch && daddrMatch) {
      const s = saddrMatch[1].replace(/\+/g, ' ').trim()
      const d = daddrMatch[1].replace(/\+/g, ' ').trim()
      if (s && d)
        return [s, d]
    }
  }
  catch {
    // ignore
  }
  return []
}

export interface ExternalTrailLink {
  title: string
  url: string
  isBike: boolean
}

/**
 * Извлекает markdown-ссылки [title](url), допуская сбалансированные скобки внутри URL.
 * Google Maps регулярно генерирует пути вида /dir/Place(Name) с неэкранированными
 * скобками — обычный regex /[^)]+/ обрезает такой URL на первой «)» и теряет
 * координатный payload и остаток имени места.
 */
export function extractMarkdownLinks(text: string): Array<{ title: string, url: string }> {
  const results: Array<{ title: string, url: string }> = []
  const linkStartRegex = /\[([^\]]+)\]\(/g
  let match: RegExpExecArray | null
  while ((match = linkStartRegex.exec(text)) !== null) {
    const title = match[1]
    const urlStart = linkStartRegex.lastIndex
    let depth = 1
    let index = urlStart
    while (index < text.length && depth > 0) {
      const char = text[index]
      if (char === '\n')
        break
      if (char === '(')
        depth++
      else if (char === ')')
        depth--
      index++
    }
    if (depth !== 0) {
      // Малформированная ссылка: пропускаем до конца строки и ищем следующие ссылки
      const nextLineBreak = text.indexOf('\n', urlStart)
      linkStartRegex.lastIndex = nextLineBreak === -1 ? text.length : nextLineBreak + 1
      continue
    }
    results.push({ title, url: text.slice(urlStart, index - 1).trim() })
    linkStartRegex.lastIndex = index
  }
  return results
}

/**
 * Находит внешние ссылки на хайкинг/вело платформы (AllTrails, Hikingbook, Komoot, Wikiloc, Strava)
 * в строках активностей для сохранения в виде интерактивных карточек-заметок.
 */
export function extractExternalTrailLinks(text: string): ExternalTrailLink[] {
  const results: ExternalTrailLink[] = []
  const trailLineRegex = /^[ \t]*(?:[*-][ \t]*)?(?:_[^_\n]*(?:хайкинг|трек|trail|вело|велотрек|маршрут)[^_\n]*_|\*\*[^*\n]*(?:хайкинг|трек|trail|вело|велотрек|маршрут)[^*\n]*\*\*):[ \t]*(.*)$/gmi
  let match: RegExpExecArray | null
  while ((match = trailLineRegex.exec(text)) !== null) {
    const lineContent = match[1]
    for (const { title: rawTitle, url: rawUrl } of extractMarkdownLinks(lineContent)) {
      const title = rawTitle.trim()
      const url = rawUrl.trim()
      const isBike = /вело|bike/i.test(match[0]) || /travelmode=bicycl|travelmode=bike|!3e1/i.test(url)
      if (/alltrails\.com|hikingbook\.net|komoot\.com|wikiloc\.com|strava\.com/i.test(url)) {
        results.push({
          title,
          url,
          isBike,
        })
      }
    }
  }
  return results
}

export function extractRouteTransportMode(url = ''): 'foot' | 'bike' | 'car' | 'transit' | undefined {
  const queryMode = url.match(/[?&]travelmode=(walking|bicycling|driving|transit)(?:&|$)/i)?.[1]?.toLowerCase()
  const dataMode = url.match(/!3e([0123])(?:!|[?&#]|$)/)?.[1]
  if (queryMode)
    return ({ walking: 'foot', bicycling: 'bike', driving: 'car', transit: 'transit' } as const)[queryMode as 'walking' | 'bicycling' | 'driving' | 'transit']
  return ({ 0: 'car', 1: 'bike', 2: 'foot', 3: 'transit' } as Record<string, 'foot' | 'bike' | 'car' | 'transit'>)[dataMode || '']
}

/** Explicit route labels override the mode encoded in the map URL. */
export function extractLabeledRouteMode(text: string, url: string): 'foot' | 'bike' | 'car' | 'transit' | 'cable' | undefined {
  const line = text.split('\n').find(line => line.includes(url))
  const label = line?.match(/Маршрут на карте\s*\(([^)]+)\)/i)?.[1]?.trim().toLowerCase()
  if (label && ['канатный транспорт', 'канатная дорога', 'фуникулёр', 'фуникулер', 'наклонный лифт', 'подъёмник', 'подъемник', 'cable'].includes(label))
    return 'cable'
  if (label === 'пешком')
    return 'foot'
  if (label === 'велосипед')
    return 'bike'
  if (label === 'авто' || label === 'такси')
    return 'car'
  if (label && ['автобус', 'поезд', 'метро', 'общественный транспорт'].includes(label))
    return 'transit'
  return undefined
}

export interface ExtractedLocation {
  name: string
  query: string
  coordinates?: [number, number]
  externalUrl?: string
  isBike?: boolean
  routeName?: string
  pointType?: 'start' | 'via' | 'end' | 'connect' | 'poi'
}

function isSupportedMapUrl(url: string): boolean {
  return /(?:google\.[^/]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps|yandex\.[^/]+\/maps|2gis\.[^/]+|openstreetmap\.org|map\.baidu\.com)/i.test(url)
}

export function extractLocationsFromText(text: string): ExtractedLocation[] {
  const locations: ExtractedLocation[] = []

  const PREFIX_CLEAN_REGEX = /^(?:Yandex Maps|Google Maps|2GIS|OpenStreetMap|AllTrails|Hikingbook|Карты Yandex|Карты Google|Карты|Maps|Map|Трек|Маршрут|Велотрек|Веломаршрут):\s*/i

  function addLocation(
    name: string,
    query?: string,
    coords?: [number, number],
    isBike?: boolean,
    routeName?: string,
    pointType?: 'start' | 'via' | 'end' | 'connect' | 'poi',
    externalUrl?: string,
  ) {
    const cleanName = name
      .replace(PREFIX_CLEAN_REGEX, '')
      .replace(/[[\]]/g, '')
      .trim()
    const cleanQuery = (query || cleanName)
      .replace(PREFIX_CLEAN_REGEX, '')
      .replace(/[[\]]/g, '')
      .trim()

    if (!cleanName && !cleanQuery && !routeName)
      return

    if (routeName) {
      locations.push({
        name: cleanName,
        query: cleanQuery || cleanName,
        coordinates: coords,
        externalUrl,
        isBike,
        routeName,
        pointType: pointType || (coords ? 'via' : 'poi'),
      })
      return
    }

    // A Markdown label may contain a human-readable suffix (for example
    // "Fenqihu Station — багаж"), while the iframe contains only the
    // canonical query ("Fenqihu Station"). Deduplicate only exact canonical
    // queries: partial title matches can be distinct places.
    const canonicalQuery = cleanQuery.toLocaleLowerCase().replace(/\s+/g, ' ').trim()
    const existing = locations.find(location =>
      !location.routeName
      && location.query.toLocaleLowerCase().replace(/\s+/g, ' ').trim() === canonicalQuery)
    if (existing) {
      if (!existing.coordinates && coords)
        existing.coordinates = coords
      if (existing.query === existing.name && cleanQuery)
        existing.query = cleanQuery
      if (isBike)
        existing.isBike = true
      if (!existing.externalUrl && externalUrl)
        existing.externalUrl = externalUrl
    }
    else {
      locations.push({
        name: cleanName || cleanQuery,
        query: cleanQuery || cleanName,
        coordinates: coords,
        externalUrl,
        isBike,
        pointType: 'poi',
      })
    }
  }

  function addRouteLocations(
    routeName: string,
    coordsList: Array<[number, number] | undefined>,
    namedList: Array<string | undefined>,
    isBike?: boolean,
    externalUrl?: string,
  ) {
    const rawSegments = routeName.split(/\s*(?:→|->|➔|—|–)\s*/).map(s => s.trim()).filter(Boolean)
    const count = Math.max(coordsList.length, namedList.length)
    if (count < 2)
      return

    for (let i = 0; i < count; i++) {
      const coords = coordsList[i]
      const named = namedList[i]
      const isStart = i === 0
      const isEnd = i === count - 1

      let pointType: 'start' | 'via' | 'end' | 'connect' = isStart ? 'start' : isEnd ? 'end' : 'via'
      let ptName = ''

      if (namedList.length === count && named) {
        ptName = named
      }
      else if (rawSegments.length === count) {
        ptName = rawSegments[i]
      }
      else if (rawSegments.length === 2 && count > 2) {
        if (isStart) {
          ptName = rawSegments[0]
        }
        else if (isEnd) {
          ptName = rawSegments[1]
        }
        else {
          pointType = 'connect'
          ptName = ''
        }
      }
      else if (rawSegments.length > 2) {
        if (isStart) {
          ptName = rawSegments[0]
        }
        else if (isEnd) {
          ptName = rawSegments[rawSegments.length - 1]
        }
        else if (i < rawSegments.length - 1) {
          ptName = rawSegments[i]
        }
        else {
          pointType = 'connect'
          ptName = ''
        }
      }
      else {
        if (isStart) {
          ptName = routeName
        }
        else if (isEnd) {
          ptName = 'Финиш'
        }
        else {
          pointType = 'connect'
          ptName = ''
        }
      }

      locations.push({
        name: ptName,
        query: ptName || named || routeName,
        coordinates: coords,
        externalUrl,
        isBike,
        routeName,
        pointType,
      })
    }
  }

  // 1. Process explicit location lines (e.g. _Ссылка на локацию_:, _Локация_:, _Хайкинг-трек_:, _Велотрек_:)
  const locLineRegex = /^[ \t]*(?:[*-][ \t]*)?(?:_[^_\n]*(?:локаци|карт|маршрут|путь|maps?|ориентир|ссылка|хайкинг|трек|trail|точк|старт|финиш|вело|велотрек)[^_\n]*_|\*\*[^*\n]*(?:локаци|карт|маршрут|путь|maps?|ориентир|ссылка|хайкинг|трек|trail|точк|старт|финиш|вело|велотрек)[^*\n]*\*\*):[ \t]*(.*)$/gmi
  let locLineMatch: RegExpExecArray | null
  while ((locLineMatch = locLineRegex.exec(text)) !== null) {
    const lineContent = locLineMatch[1]
    const isLineBike = /вело|bike/i.test(locLineMatch[0])

    const markdownLinks = extractMarkdownLinks(lineContent)
    let foundLink = false
    for (const { title: linkTitle, url: linkUrl } of markdownLinks) {
      foundLink = true
      // Внешние трек-сервисы (AllTrails и т.п.) рисуются как trail-карточки,
      // а не как точки маршрута; их не нужно геокодировать.
      if (!isSupportedMapUrl(linkUrl) && /alltrails\.com|hikingbook\.net|komoot\.com|wikiloc\.com|strava\.com/i.test(linkUrl))
        continue
      const isBike = isLineBike || /travelmode=bicycl|travelmode=bike|!3e1/i.test(linkUrl)
      const externalUrl = isSupportedMapUrl(linkUrl) ? linkUrl : undefined

      let locationName = linkTitle
      const stripped = linkTitle.replace(PREFIX_CLEAN_REGEX, '').trim()
      if (stripped && !/^(?:Google Maps|Yandex Maps|2GIS|OpenStreetMap|AllTrails|Hikingbook|Карты|Maps|Ссылка|Локация|Маршрут|Трек|Велотрек|Веломаршрут)$/i.test(stripped)) {
        locationName = stripped
      }
      else {
        locationName = ''
      }

      let locationQuery = locationName
      try {
        const decoded = decodeURIComponent(linkUrl)
        const qMatch = decoded.match(/[?&](?:q|query)=(?:loc:)?([^&]+)/i)
        if (qMatch && qMatch[1].trim()) {
          const qVal = qMatch[1].replace(/\+/g, ' ').trim()
          if (qVal && !/^[-\d.,\s]+$/.test(qVal)) {
            locationQuery = qVal
            if (!locationName) {
              locationName = qVal
            }
          }
        }
        else {
          const searchMatch = decoded.match(/\/maps\/search\/([^?#]+)/i)
          if (searchMatch && searchMatch[1].trim()) {
            const searchVal = searchMatch[1].replace(/\+/g, ' ').trim()
            if (searchVal && !/^[-\d.,\s]+$/.test(searchVal)) {
              locationQuery = searchVal
              if (!locationName) {
                locationName = searchVal
              }
            }
          }
        }
      }
      catch {
        // ignore
      }

      if (!locationName) {
        locationName = locationQuery || linkTitle
      }

      const allCoords = extractAllCoordinatesFromUrl(linkUrl)
      const namedWaypoints = extractNamedWaypointsFromUrl(linkUrl)
      const routeEndpoints = extractRouteEndpointsFromUrl(linkUrl)
      if (routeEndpoints && routeEndpoints.length > 1) {
        addRouteLocations(
          locationName,
          routeEndpoints.map(endpoint => endpoint.coords),
          routeEndpoints.map(endpoint => endpoint.name),
          isBike,
          externalUrl,
        )
      }
      else if (allCoords.length > 1 || namedWaypoints.length > 1) {
        addRouteLocations(locationName, allCoords, namedWaypoints, isBike, externalUrl)
      }
      else {
        const coords = allCoords.length === 1 ? allCoords[0] : extractCoordinatesFromUrl(linkUrl)
        addLocation(locationName, locationQuery, coords, isBike, undefined, undefined, externalUrl)
      }
    }

    const iframeRegex = /<iframe[^>]*src=["'](https?:\/\/[^"']+)["'][^>]*>/gi
    let iframeMatch: RegExpExecArray | null
    while ((iframeMatch = iframeRegex.exec(lineContent)) !== null) {
      const iframeSrc = iframeMatch[1]
      const coords = extractCoordinatesFromUrl(iframeSrc)
      if (coords && locations.length > 0 && !locations[locations.length - 1].coordinates) {
        locations[locations.length - 1].coordinates = coords
      }
      else if (coords && locations.length === 0) {
        // Standalone iframe inside location line with coords but no link
        addLocation('Локация на карте', 'Локация на карте', coords, isLineBike)
      }
    }

    if (!foundLink && !lineContent.includes('<iframe')) {
      const plain = lineContent.replace(/<[^>]+>/g, '').trim()
      if (plain)
        addLocation(plain, plain, undefined, isLineBike)
    }
  }

  // Strip explicit location lines so that standalone iframes/links don't re-process them
  const remainingText = text.replace(locLineRegex, '')

  // 2. Standalone iframes in text
  const standaloneIframeRegex = /<iframe[^>]*src=["'](https?:\/\/[^"']+)["'][^>]*>/gi
  let stdIframeMatch: RegExpExecArray | null
  while ((stdIframeMatch = standaloneIframeRegex.exec(remainingText)) !== null) {
    const src = stdIframeMatch[1]
    const coords = extractCoordinatesFromUrl(src)
    if (coords && locations.length > 0 && !locations[locations.length - 1].coordinates) {
      locations[locations.length - 1].coordinates = coords
    }
    else if (coords && locations.length === 0) {
      addLocation('Локация на карте', 'Локация на карте', coords)
    }
    else if (!coords) {
      // Try to extract query parameter from iframe if present
      try {
        const decoded = decodeURIComponent(src)
        const qMatch = decoded.match(/[?&]q=([^&]+)/i)
        if (qMatch && qMatch[1].trim()) {
          const qVal = qMatch[1].replace(/\+/g, ' ').trim()
          if (qVal && !/^[-\d.,\s]+$/.test(qVal)) {
            addLocation(qVal, qVal)
          }
        }
      }
      catch {
        // ignore
      }
    }
  }

  // 3. Standalone map markdown links in text
  const standaloneTitlePrefix = /^(?:Yandex Maps|Google Maps|2GIS|OpenStreetMap|AllTrails|Hikingbook|Карты|Maps|Трек|Маршрут|Велотрек|Веломаршрут).+/i
  for (const { title, url } of extractMarkdownLinks(remainingText)) {
    if (!standaloneTitlePrefix.test(title))
      continue
    const allCoords = extractAllCoordinatesFromUrl(url)
    const namedWaypoints = extractNamedWaypointsFromUrl(url)
    // «Маршрут метро» и подобные подписи не должны превращать обычные ссылки (PDF/статьи) в локации.
    if (!isSupportedMapUrl(url) && allCoords.length === 0 && namedWaypoints.length === 0)
      continue
    const isBike = /вело|bike/i.test(title) || /travelmode=bicycl|travelmode=bike|!3e1/i.test(url)
    const externalUrl = isSupportedMapUrl(url) ? url : undefined
    const cleanTitle = title.replace(PREFIX_CLEAN_REGEX, '').trim() || title
    if (allCoords.length > 1 || namedWaypoints.length > 1) {
      addRouteLocations(cleanTitle, allCoords, namedWaypoints, isBike, externalUrl)
    }
    else {
      const coords = allCoords.length === 1 ? allCoords[0] : extractCoordinatesFromUrl(url)
      addLocation(cleanTitle, cleanTitle, coords, isBike, undefined, undefined, externalUrl)
    }
  }

  return locations
}
