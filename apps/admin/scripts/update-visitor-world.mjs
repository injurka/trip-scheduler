// Regenerate with bun apps/admin/scripts/update-visitor-world.mjs from the repository root.
// Natural Earth Admin 0 v5.1.2, public domain: https://www.naturalearthdata.com/about/terms-of-use/
// Country labels are map anchors only. They are never visitor or device coordinates.
import { writeFile } from 'node:fs/promises'

const source = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson'
const world = new Map()
const territories = { GF: '', SJ: '' }
const round = value => Math.round(value * 1000) / 1000
const project = ([lon, lat]) => [round(lon + 180), round(90 - lat)]

// These Natural Earth labels are outside their country after generalisation.
const anchors = {
  BQ: [-68.25, 12.17],
  CC: [96.91, -12.19],
  GQ: [10.37, 1.65],
  GS: [-36.47, -54.43],
  IO: [72.418, -7.328],
  MO: [113.513, 22.221],
  NZ: [176.58, -38.07],
  ST: [6.6, 0.23],
  TT: [-61.29, 10.45],
  VA: [12.434, 41.902],
  VC: [-61.2, 13.25],
}

function ringPath(ring, precision) {
  // Natural Earth already clips rings at ±180°. Keep both halves in separate subpaths.
  const points = ring.slice(0, -1).map(point => project(point).map(n => Number(n.toFixed(precision))))
  const lines = []
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i]
    const [u, v] = points[(i + 1) % points.length]
    if (Math.abs(u - x) > 180)
      throw new Error('Unsplit antimeridian crossing')
    if (i < points.length - 1 && (x !== u || y !== v))
      lines.push(`${round(u - x)} ${round(v - y)}`)
  }
  return lines.length < 2 ? '' : `M${points[0]}l${lines.join(' ').replace(/ -/g, '-').replace(/\b0\./g, '.')}z`
}

// Supplement the overview with smaller islands and territories from the map unit layers.
for (const layer of ['110m_admin_0_countries', '50m_admin_0_map_units', '10m_admin_0_map_units']) {
  const response = await fetch(`${source}/ne_${layer}.geojson`)
  if (!response.ok)
    throw new Error(`${layer} HTTP ${response.status}`)
  const covered = new Set(world.keys())
  for (const { properties: p, geometry } of (await response.json()).features) {
    const code = { CYN: 'CY', SOL: 'SO', UMI: 'UM' }[p.ADM0_A3] ?? p.ISO_A2_EH
    if (!/^[A-Z]{2}$/.test(code) || code === 'AQ' || code === 'XD' || covered.has(code))
      continue
    const anchor = anchors[code] ?? [p.LABEL_X, p.LABEL_Y]
    const country = world.get(code) ?? { path: territories[code] ?? '', center: project(anchor) }
    if (p.ISO_A2_EH === code && code !== 'AG')
      country.center = project(anchor)
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
    for (const polygon of polygons) {
      // Keep shared 110m boundaries, but use separate ISO codes for French Guiana and Svalbard.
      if (territories[code])
        continue
      const [lon, lat] = polygon[0][0]
      const path = polygon.map(ring => ringPath(ring, layer.startsWith('110m') ? 2 : 3)).join('')
      if (code === 'FR' && lon < -40)
        territories.GF += path
      else if (code === 'NO' && lat > 74)
        territories.SJ += path
      else
        country.path += path
    }
    world.set(code, country)
  }
}

if (world.size !== 249 || [...world.values()].some(entry => !entry.path || !entry.center.every(Number.isFinite)))
  throw new Error('Expected ISO 3166-1 countries and territories, excluding AQ and including XK')
const file = new URL('../src/04.features/visitors/world.json', import.meta.url)
await writeFile(file, `${JSON.stringify(Object.fromEntries([...world].sort()), null, 2)}\n`)
