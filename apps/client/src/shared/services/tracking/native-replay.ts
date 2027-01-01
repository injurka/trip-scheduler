import type { NativeTrackingPosition } from './native-location'
import { invoke } from '@tauri-apps/api/core'

interface ReplayRange {
  ownerId: string
  sessionId: string
  after: number
  through: number
  isCurrent: () => boolean
  append: (batch: NativeTrackingPosition[]) => void
}

/** Read the active journal in bounded pages, independently of sync acknowledgements. */
export async function replayNativeSession(range: ReplayRange) {
  let from = range.after + 1
  const until = range.through + 1

  while (from < until && range.isCurrent()) {
    const rows = await invoke<NativeTrackingPosition[]>('tracking_get_local_points', {
      ownerId: range.ownerId,
      replaySession: range.sessionId,
      from,
      until,
    })

    if (!range.isCurrent())
      return

    if (!Array.isArray(rows))
      throw new Error('Некорректный ответ журнала GPS')

    if (!rows.length)
      return

    const batch = rows.filter(p => p.ownerId === range.ownerId && p.sessionId === range.sessionId && p.timestamp != null && p.timestamp >= from && p.timestamp < until)
      .sort((a, b) => a.timestamp! - b.timestamp!)

    if (batch.length !== rows.length)
      throw new Error('Ответ журнала GPS не соответствует записи')

    range.append(batch)
    from = batch.at(-1)!.timestamp! + 1

    if (rows.length < 500)
      return

    // Yield between pages so a long background recording does not block controls.
    await new Promise(resolve => setTimeout(resolve, 0))
  }
}
