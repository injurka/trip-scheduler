// Build static station-to-station paths from public data, without any recorded user locations.
import { join } from 'node:path'

type Coordinate = [number, number]
interface Station { id: string, latitude: number, longitude: number }
interface Line { id: string, stations: Station[] }
interface OsmElement {
  type: 'node' | 'way' | 'relation'
  id: number
  nodes: number[]
  lat: number
  lon: number
  members: { role: string, type: string, ref: number }[]
}
const folder = Bun.argv[2]
if (!folder)
  throw new Error('Provide a directory containing OSM relation/full JSON files and GTFS shapes.txt')

const osmIds: Record<string, number> = {
  'tw-taipei-br': 447449,
  'tw-taipei-r': 5633242,
  'tw-taipei-r-xinbeitou': 2665129,
  'tw-taipei-g': 4250357,
  'tw-taipei-g-xiaobitan': 4250381,
  'tw-taipei-o-huilong': 4250355,
  'tw-taipei-o-luzhou': 4250354,
  'tw-taipei-bl': 9437776,
  'tw-taipei-y': 3322093,
}
const gtfsIds: Record<string, string> = {
  'my-kuala-lumpur-line-ampang': 'shp_AG_0',
  'my-kuala-lumpur-line-sri-petaling': 'shp_PH_0',
  'my-kuala-lumpur-line-kelana-jaya': 'shp_KJ_0',
  'my-kuala-lumpur-line-monorail': 'shp_MR_0',
  'my-kuala-lumpur-line-kajang': 'shp_MRT_0',
  'my-kuala-lumpur-line-putrajaya': 'shp_PYL_0',
  'my-kuala-lumpur-line-shah-alam': 'shp_SA_0',
}

async function readOsm(id: number): Promise<Coordinate[]> {
  const { elements }: { elements: OsmElement[] } = await Bun.file(join(folder, `${id}.json`)).json()
  const byId = (type: string) => new Map(elements.filter(x => x.type === type).map(x => [x.id, x]))
  const nodes = byId('node')
  const ways = byId('way')
  const members = byId('relation').get(id)!.members
  const remaining = members.filter(m => m.type === 'way' && ['', 'forward', 'backward'].includes(m.role)).map(m => ways.get(m.ref)!.nodes)
  const ends = remaining.flatMap(way => [way[0], way.at(-1)!])
  const start = ends.find(x => ends.indexOf(x) === ends.lastIndexOf(x))
  if (!start)
    throw new Error(`Relation ${id} has no unique terminal`)
  const path = [start]
  while (remaining.length) {
    const end = path.at(-1)!
    const continuations = remaining.filter(w => w[0] === end || w.at(-1) === end)
    if (continuations.length !== 1)
      throw new Error(`Disconnected or ambiguous relation ${id} near node ${end}`)
    const way = continuations[0]
    remaining.splice(remaining.indexOf(way), 1)
    path.push(...(way[0] === end ? way : way.toReversed()).slice(1))
  }
  return path.map(n => [nodes.get(n)!.lon, nodes.get(n)!.lat])
}

async function readGtfs() {
  const file = await Bun.file(join(folder, 'shapes.txt')).text()
  const [header, ...rows] = file.trim().replaceAll('"', '').split(/\r?\n/)
  const fields = header.split(',')
  const column = (name: string) => fields.indexOf(`shape_${name}`)
  const entries = new Map<string, { seq: number, point: Coordinate }[]>()
  for (const row of rows) {
    const values = row.split(',')
    const id = values[column('id')]
    const group = entries.get(id) ?? []
    group.push({ seq: Number(values[column('pt_sequence')]), point: [Number(values[column('pt_lon')]), Number(values[column('pt_lat')])] })
    entries.set(id, group)
  }
  return (id: string) => entries.get(id)!.sort((a, b) => a.seq - b.seq).map(e => e.point)
}

function project(station: Station, shape: Coordinate[]) {
  const scale = Math.cos(station.latitude * Math.PI / 180)
  let best = { distance: Infinity, position: -1, coordinate: [0, 0] as Coordinate }
  for (let i = 1; i < shape.length; i++) {
    const [lng, lat] = shape[i - 1]
    const x = (station.longitude - lng) * scale
    const y = station.latitude - lat
    const dx = (shape[i][0] - lng) * scale
    const dy = shape[i][1] - lat
    const k = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)))
    const distance = Math.hypot(x - k * dx, y - k * dy) * 111_195
    if (distance < best.distance)
      best = { distance, position: i - 1 + k, coordinate: [lng + k * dx / scale, lat + k * dy] }
  }
  return best
}

function cut(line: Line, shape: Coordinate[]) {
  if (shape.length < 2 || shape.some(([lng, lat]) => !Number.isFinite(lat + lng) || Math.abs(lng) > 180 || Math.abs(lat) > 90))
    throw new Error(`Invalid coordinates on ${line.id}`)
  const stations = line.stations
  if (project(stations[0], shape).position > project(stations.at(-1)!, shape).position)
    shape.reverse()
  const snapped = stations.map(s => project(s, shape))
  const edges: Record<string, string> = {}
  for (let i = 1; i < stations.length; i++) {
    const a = snapped[i - 1]
    const b = snapped[i]
    if (a.distance > 200 || b.distance > 200 || a.position >= b.position) {
      console.warn('No matching shape', stations[i - 1].id, stations[i].id)
      continue
    }
    const points = [a.coordinate, ...shape.slice(Math.floor(a.position) + 1, Math.ceil(b.position)), b.coordinate]
    edges[`${stations[i - 1].id}>${stations[i].id}`] = points.map(p => p.map(x => +x.toFixed(6)).join(',')).join(';')
  }
  return edges
}

async function build(city: string, source: 'osm' | 'gtfs') {
  const { lines }: { lines: Line[] } = await Bun.file(join(import.meta.dir, 'data', `${city}.json`)).json()
  const gtfs = source === 'gtfs' ? await readGtfs() : undefined
  const out: Record<string, Record<string, string>> = {}
  for (const line of lines) {
    const shape = gtfs ? gtfs(gtfsIds[line.id]) : await readOsm(osmIds[line.id])
    out[line.id] = cut(line, shape)
    console.log(line.id, Object.keys(out[line.id]).length, '/', line.stations.length - 1)
  }
  await Bun.write(join(import.meta.dir, 'shapes', `${city}.json`), `${JSON.stringify(out, null, 2)}\n`)
}

async function main() {
  await build('taipei', 'osm')
  await build('kuala-lumpur', 'gtfs')
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
