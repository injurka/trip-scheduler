import type { MiddlewareHandler } from 'hono'
import type { Logger } from '~/lib/logger'
import { readFileSync } from 'node:fs'
import { isIP } from 'node:net'
import { getConnInfo } from 'hono/bun'
import ipaddr from 'ipaddr.js'
import { cityDatabase, geoIpPath } from './geoip-db'

interface CityRecord {
  country?: { iso_code?: string }
  city?: { names?: { ru?: string, en?: string } }
}

interface VisitorGeo {
  geoCountryCode: string
  geoCity: string | null
}

declare module 'hono' {
  interface ContextVariableMap {
    visitorGeo?: () => VisitorGeo | null
  }
}

function proxyNetwork(value: string) {
  const [host, prefix] = value.split('/')
  const family = isIP(host)
  if (!family || host.includes('%') || (prefix !== undefined && !/^[1-9]\d{0,2}$/.test(prefix)))
    throw new Error('Invalid GEOIP_TRUSTED_PROXIES')
  return ipaddr.parseCIDR(prefix === undefined ? `${host}/${family === 4 ? 32 : 128}` : value)
}

function resolveAddress(proxies: string) {
  const networks = proxies.split(',').map(item => item.trim()).filter(Boolean).map(proxyNetwork)
  return (peer: string, forwarded?: string) => {
    let current = peer
    let chain: string[] | undefined
    // Discard only the hops we control. Never search past an untrusted or invalid hop.
    while (isIP(current) && !current.includes('%')) {
      const address = ipaddr.process(current)
      if (!networks.some(([network, bits]) => address.kind() === network.kind() && address.match(network, bits)))
        return address.range() === 'unicast' ? address.toString() : null
      if (!forwarded || forwarded.length > 1024)
        return null
      chain ??= forwarded.split(',')
      current = chain.pop()?.trim() ?? ''
    }
    return null
  }
}

function location(record: CityRecord | null): VisitorGeo | null {
  const code = record?.country?.iso_code
  if (typeof code !== 'string' || !/^[A-Z]{2}$/.test(code) || code === 'ZZ' || code === 'XX')
    return null
  const names = record?.city?.names
  // DB-IP sometimes adds a neighbourhood in parentheses.
  const city = (names?.ru?.trim() || names?.en)?.split(' (', 1)[0].trim()
  return {
    geoCountryCode: code,
    geoCity: city && !city.includes('\0') && city.length <= 100 ? city : null,
  }
}

export function geoIpMiddleware(lookup: (address: string) => CityRecord | null, proxies = ''): MiddlewareHandler {
  const resolve = resolveAddress(proxies)
  return async (c, next) => {
    // bodyLimit may replace the Request, so ask Bun for the peer before reading the body.
    let peer: string | undefined
    try {
      peer = getConnInfo(c).remote.address
    }
    catch {
      // Requests without a Bun server have no verifiable peer.
    }
    if (peer) {
      let result: VisitorGeo | null | undefined
      c.set('visitorGeo', () => {
        // A tRPC batch shares the same connection. Never cache addresses across requests.
        if (result === undefined) {
          result = null
          try {
            const address = resolve(peer, c.req.header('x-forwarded-for'))
            if (address)
              result = location(lookup(address))
          }
          catch {
            // A lookup error may contain an IP. Do not log it or interrupt the request.
          }
        }
        return result
      })
    }
    await next()
  }
}

export function loadGeoIp(logger: Logger) {
  if (process.env.TELEMETRY_ENABLED === 'false' || process.env.GEOIP_ENABLED === 'false')
    return
  try {
    const reader = cityDatabase(readFileSync(geoIpPath))
    const middleware = geoIpMiddleware(address => reader.get(address), process.env.GEOIP_TRUSTED_PROXIES)
    logger.info(`GeoIP · DB-IP City Lite · ${reader.metadata.buildEpoch.toISOString().slice(0, 10)}`)
    return middleware
  }
  catch {
    logger.warn('GeoIP отключён. Проверьте базу DB-IP City Lite и GEOIP_TRUSTED_PROXIES.')
  }
}
