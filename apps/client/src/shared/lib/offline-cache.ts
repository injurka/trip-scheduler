import { resolveApiUrl, stripAuthTokenFromUrl } from './url'

export const OFFLINE_CACHE_READY_URL = 'https://offline.trip-scheduler.local/ready'
export const OFFLINE_CACHE_PREFIX = 'trip-scheduler-offline-v2-'

export function getOfflineAccountId(): string | null {
  try {
    const user = JSON.parse(localStorage.getItem('auth_user') || 'null')

    return typeof user?.id === 'string' ? user.id : null
  }
  catch {
    return null
  }
}

export function getOfflineCachePrefix(accountId: string): string {
  return `${OFFLINE_CACHE_PREFIX}${encodeURIComponent(accountId)}:`
}

async function matchMedia(cache: Cache, url: string) {
  if (!await cache.match(OFFLINE_CACHE_READY_URL))
    return null

  const cleanUrl = stripAuthTokenFromUrl(url)

  return await cache.match(url) ?? (cleanUrl !== url ? cache.match(cleanUrl) : null)
}

/** Reuse the cache list only for the lifetime of a single viewer session. */
export function createOfflineMediaLookup() {
  const accountId = getOfflineAccountId()
  let names: Promise<string[]> | undefined

  return async (rawUrl: string): Promise<Response | null> => {
    if (!accountId || typeof caches === 'undefined' || !rawUrl || getOfflineAccountId() !== accountId)
      return null

    const url = resolveApiUrl(rawUrl)

    try {
      names ??= caches.keys().then(keys => keys.filter(name => name.startsWith(getOfflineCachePrefix(accountId))).reverse())

      for (const name of await names) {
        const response = await matchMedia(await caches.open(name), url)

        if (response && getOfflineAccountId() === accountId)
          return response
      }

      return null
    }
    catch {
      names = undefined

      return null
    }
  }
}

export function findOfflineMediaResponse(url: string) {
  return createOfflineMediaLookup()(url)
}

export async function getOfflineImageUrl(url: string, lookup = findOfflineMediaResponse): Promise<string | null> {
  try {
    const response = await lookup(url)

    // Opaque responses can be served by a SW but cannot be decoded into a Blob in a WebView.
    if (!response || response.type === 'opaque')
      return null

    return URL.createObjectURL(await response.blob())
  }
  catch {
    return null
  }
}
