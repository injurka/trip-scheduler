import { useEventListener } from '@vueuse/core'
import { onBeforeUnmount, shallowReactive } from 'vue'
import { createOfflineMediaLookup, getOfflineAccountId, getOfflineImageUrl } from '~/shared/lib/offline-cache'

export function useViewerOfflineUrls() {
  const blobs = shallowReactive(new Map<string, string>())
  const misses = new Set<string>()
  const pending = new Map<string, Promise<string | null>>()
  let wanted = new Set<string>()
  let account = getOfflineAccountId()
  let lookup = createOfflineMediaLookup()

  function release() {
    pending.clear()
    misses.clear()

    for (const blob of blobs.values())
      URL.revokeObjectURL(blob)

    blobs.clear()
    wanted.clear()
  }

  function pump() {
    for (const url of wanted) {
      if (pending.size >= 4)
        return

      if (blobs.has(url) || misses.has(url) || pending.has(url))
        continue

      const request = getOfflineImageUrl(url, lookup)
      pending.set(url, request)
      void request.then((blob) => {
        const valid = pending.get(url) === request

        if (valid)
          pending.delete(url)

        if (!valid || !wanted.has(url) || account !== getOfflineAccountId()) {
          if (blob)
            URL.revokeObjectURL(blob)
        }
        else if (blob) {
          blobs.set(url, blob)
        }
        else {
          misses.add(url)
        }

        if (valid && account === getOfflineAccountId())
          pump()
      })
    }
  }

  function update(urls: string[]) {
    if (account !== getOfflineAccountId() || !urls.length) {
      release()
      account = getOfflineAccountId()
      lookup = createOfflineMediaLookup()
    }

    wanted = new Set(urls)

    if (!account)
      return

    for (const [url, blob] of blobs) {
      if (!wanted.has(url)) {
        URL.revokeObjectURL(blob)
        blobs.delete(url)
      }
    }

    pump()
  }

  function invalidate() {
    const urls = [...wanted]
    release()
    account = getOfflineAccountId()
    lookup = createOfflineMediaLookup()
    update(urls)
  }

  useEventListener(window, 'tracking-owner-changed', invalidate)
  useEventListener(window, 'offline-media-changed', invalidate)
  useEventListener('storage', (event) => {
    if (event.key === 'auth_user' || event.key === null)
      invalidate()
  })
  onBeforeUnmount(release)

  return { blobs, update }
}
