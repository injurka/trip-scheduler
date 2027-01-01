import type { DaySummary } from '../models/types'
import type { PendingReviewRequest } from './review-pending.worker'

export function reviewPending(input: PendingReviewRequest, signal: AbortSignal): Promise<DaySummary> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker(new URL('./review-pending.worker.ts', import.meta.url), { type: 'module' })
    const timer = setTimeout(fail, 30_000)

    function finish() {
      worker.terminate()
      clearTimeout(timer)
      signal.removeEventListener('abort', fail)
    }
    function fail() {
      finish()
      reject(new Error('Не удалось проверить локальные точки'))
    }
    worker.onerror = worker.onmessageerror = fail
    worker.onmessage = ({ data }: MessageEvent<DaySummary>) => {
      finish()
      resolve(data)
    }
    signal.addEventListener('abort', fail, { once: true })

    try {
      worker.postMessage(input)
    }
    catch {
      fail()
    }
  })
}
