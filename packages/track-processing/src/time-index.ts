/** First point strictly after the requested time; input stays sorted and untouched. */
export function upperTimeIndex<T extends { tsUtc: number }>(points: T[], time: number): number {
  let low = 0
  let high = points.length

  while (low < high) {
    const middle = (low + high) >>> 1

    if (points[middle].tsUtc <= time)
      low = middle + 1
    else
      high = middle
  }

  return low
}
