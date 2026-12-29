const key = 'trip-scheduler.admin.session'

export function readTabSession(): unknown {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null')
  }
  catch {
    return undefined
  }
}

export function writeTabSession(value: unknown) {
  try {
    if (value)
      sessionStorage.setItem(key, JSON.stringify(value))
    else
      sessionStorage.removeItem(key)
  }
  catch { /* The in-memory session still works if browser storage is disabled. */ }
}
