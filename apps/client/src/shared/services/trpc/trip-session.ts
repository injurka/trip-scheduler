import { getErrorStatus } from '@injurka/type-utils'
import { watch } from 'vue'
import { useRequestStore } from '~/plugins/request'
import { isAppOnline } from '~/shared/lib/connectivity'
import { EAuthRequestKeys, useAuthStore } from '~/shared/store/auth.store'
import { trpc } from './trpc.service'

function waitForSession(auth: ReturnType<typeof useAuthStore>, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    let stop: () => void
    function done() {
      stop()
      signal.removeEventListener('abort', done)
      resolve()
    }

    stop = watch(() => auth.isInitialized, done)
    signal.addEventListener('abort', done, { once: true })
  })
}

async function verifySession(
  auth: ReturnType<typeof useAuthStore>,
  token: string,
  restoring: boolean,
  signal: AbortSignal,
) {
  if (!auth.isInitialized)
    await waitForSession(auth, signal)
  else if (!restoring && token === auth.tokenPair.accessToken && auth.tokenPair.refreshToken)
    await trpc.user.me.query(undefined, { signal })

  signal.throwIfAborted()

  // If the profile request failed in transit, the server has only rejected
  // guest access. Keep the local snapshot until the session can be verified.
  if (restoring && auth.user && auth.tokenPair.accessToken === token && useRequestStore().statuses.get(EAuthRequestKeys.ME) === 'error')
    throw new TypeError('Не удалось подтвердить сессию. Попробуйте обновить маршрут ещё раз.')
}

function canRetry(auth: ReturnType<typeof useAuthStore>, owner: string, token: string) {
  return isAppOnline() && auth.user?.id === owner && !!auth.tokenPair.accessToken && auth.tokenPair.accessToken !== token
}

/**
 * The public trip endpoint sees an expired bearer as a guest. A private trip
 * can therefore return 403 while user.me is still rotating the same session.
 * Replay once only if the original account actually acquired a new token.
 */
export async function withTripSessionRetry<T>(load: () => Promise<T>, signal: AbortSignal): Promise<T> {
  const auth = useAuthStore()
  const owner = auth.user?.id
  const token = auth.tokenPair.accessToken
  const restoring = !auth.isInitialized

  try {
    return await load()
  }
  catch (error) {
    signal.throwIfAborted()

    if (getErrorStatus(error) !== 403 || !owner || !token || auth.user?.id !== owner || !isAppOnline())
      throw error

    await verifySession(
      auth,
      token,
      restoring,
      signal,
    )

    if (!canRetry(auth, owner, token))
      throw error

    return load()
  }
}
