import { describe, expect, it } from 'bun:test'
import { extractPostTrack, trackRoutes } from '../src/renderer/components/05.modules/post/lib/activity-track'

function segment(minutes: number[], activity = 'walk') {
  return {
    activity,
    simplifiedPoints: minutes.map(i => ({
      tsUtc: Date.UTC(
        2026,
        11,
        1,
        16,
        i,
      ),
      lat: 10,
      lng: 100 + i / 100,
    })),
  }
}

describe('post activity tracks', () => {
  it('uses the selected local day and inclusive minutes and outputs only coordinates', () => {
    const track = extractPostTrack(
      [segment([-1, 0, 1, 2, 3])],
      '2026-12-02',
      'Asia/Singapore',
      '00:01',
      '00:02',
    )
    expect(track).toEqual([[[100.01, 10], [100.02, 10]]])
  })
  it('keeps breaks, skips stops and does not connect isolated points', () => {
    const track = extractPostTrack(
      [segment([0, 1]), segment([2, 3], 'still'), segment([5]), segment([6, 7])],
      '2026-12-02',
      'Asia/Singapore',
      '00:00',
      '23:59',
    )
    expect(track).toEqual([[[100, 10], [100.01, 10]], [[100.06, 10], [100.07, 10]]])
    expect(trackRoutes(track).map(route => route.geometry)).toEqual(track)
  })
  it('bounds large tracks and retains the endpoints', () => {
    const line = segment(Array.from({ length: 12001 }, (_, i) => i / 100))
    const [track] = extractPostTrack(
      [line],
      '2026-12-02',
      'Asia/Singapore',
      '00:00',
      '23:59',
    )
    expect(track.length).toBeLessThanOrEqual(10000)
    expect(track[0]).toEqual([100, 10])
    expect(track.at(-1)).toEqual([101.2, 10])
  })
})
