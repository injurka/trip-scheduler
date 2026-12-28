/** Both the importer and the map must follow the same arc of a circular line. */
export function getCircularMetroPath<T>(line: { id: string, stations: T[] }, start: number, end: number) {
  const count = line.stations.length
  const forward = (end - start + count) % count
  const backward = count - forward
  // Seoul Line 6 trains only run Eungam → Yeokchon → … → Gusan → Eungam.
  const step = line.id === 'kr-seoul-line-6-eungam' || forward <= backward ? 1 : -1
  const stops = step === 1 ? forward : backward
  const stations = Array.from({ length: stops + 1 }, (_, index) => line.stations[(start + step * index + count) % count]!)
  return { stations, step }
}
