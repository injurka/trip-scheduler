interface RequestOptions {
  accessToken?: string
  signal?: AbortSignal
}

const api = import.meta.env.DEV ? '' : (import.meta.env.VITE_APP_SERVER_URL || '')

// Show the actual destination without credentials, paths or query parameters.
export function apiHost() {
  return import.meta.env.ADMIN_DEV_HOST || new URL(api || '/', location.origin).host
}

export function avatarImage(value?: string | null) {
  if (value?.startsWith('avatars/'))
    return `${api}/image/${value}?w=112&h=112&fmt=webp`
  return value?.startsWith('https://') ? value : undefined
}

export function postAdmin(path: 'login' | 'report' | 'monitoring' | 'issue' | 'lookup', body: unknown, options: RequestOptions = {}) {
  const timeout = AbortSignal.timeout(30000)
  return fetch(`${api}/api/admin/${path}`, {
    method: 'POST',
    signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
    credentials: 'omit',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {}),
    },
    body: JSON.stringify(body),
  })
}
