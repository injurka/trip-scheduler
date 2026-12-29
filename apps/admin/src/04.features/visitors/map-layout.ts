import type { VisitorPlace } from '@injurka/trip-contract/admin'
import geometry from './world.json'

export const world: Record<string, { path: string, center: number[] }> = geometry

const wrap = (x: number) => ((x % 360) + 360) % 360
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

export function mapPoint(place: VisitorPlace) {
  const { center, countryCode } = place
  const point = center ? [center.lng + 180, 90 - center.lat] : world[countryCode]?.center
  if (!point)
    return
  const [x, y] = point
  return { x, y, key: center ? `${countryCode}:${place.city}` : countryCode, city: !!center }
}

interface Point { x: number, y: number, city: boolean }

export function mapLayout(points: Point[], selected: Point | undefined, ratio: number, zoom: number) {
  // Cut the globe in the largest empty gap. Fiji and Samoa should fit together.
  const xs = points.map(p => p.x).sort((a, b) => a - b)
  let gap = 0
  let left = 0
  for (const [i, x] of xs.entries()) {
    const distance = x - (xs[i - 1] ?? xs.at(-1)! - 360)
    if (distance > gap) {
      gap = distance
      left = x
    }
  }
  const top = Math.min(...points.map(p => p.y))
  const bottom = Math.max(...points.map(p => p.y))
  const minimum = points.length > 1 ? 14 : points[0]?.city ? 35 : 60
  const auto = Math.max(minimum, (360 - gap) * 1.28, (bottom - top) * ratio * 1.5)
  const focus = zoom > 0 && selected
  const width = clamp(Math.min(360, auto) / 2 ** zoom, 5, 360)
  const height = focus ? width / ratio : Math.max(width / ratio, (bottom - top) * 1.1)
  const cx = focus ? focus.x : points.length ? left + (360 - gap) / 2 : 180
  const cy = focus ? focus.y : points.length ? (top + bottom) / 2 : 90
  const x = wrap(cx - width / 2)
  const y = height >= 180 ? (180 - height) / 2 : clamp(cy - height / 2, 0, 180 - height)
  return {
    box: [x, y, width, height].join(' '),
    repeat: x + width > 360,
    width,
    position(point: Point) {
      const u = wrap(point.x - x) / width
      const v = (point.y - y) / height
      if (u > 1 || v < 0 || v > 1)
        return
      return { u, v }
    },
  }
}

// Keep each group's first position fixed. Moving it to the centroid after
// adding a neighbour could make two previously separate targets overlap.
export const pinSize = 36
export function groupPins<T extends { u: number, v: number }>(pins: T[], width: number, height: number) {
  const groups: { x: number, y: number, pins: T[] }[] = []
  const radius = pinSize / 2 + 3
  for (const pin of pins) {
    const x = clamp(pin.u * width, radius, width - radius)
    const y = clamp(pin.v * height, radius, height - radius)
    const group = groups.find(g => Math.abs(x - g.x) < pinSize + 4 && Math.abs(y - g.y) < pinSize + 4)
    if (group)
      group.pins.push(pin)
    else
      groups.push({ x, y, pins: [pin] })
  }
  return groups
}
