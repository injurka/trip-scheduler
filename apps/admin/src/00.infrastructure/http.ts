interface RequestOptions {
  accessToken?: string
  signal?: AbortSignal
}

export function postAdmin(path: 'login' | 'report' | 'monitoring' | 'issue', body: unknown, options: RequestOptions = {}) {
  const api = import.meta.env.DEV ? '' : (import.meta.env.VITE_APP_SERVER_URL || '')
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
