export function preferencesFor(adminId: string) {
  const key = `trip-scheduler.admin.preferences.v1.${adminId}`
  return {
    read(): unknown {
      try {
        return JSON.parse(localStorage.getItem(key) ?? '{}')
      }
      catch {
        return {}
      }
    },
    save(value: unknown) {
      try {
        localStorage.setItem(key, JSON.stringify(value))
        return true
      }
      catch {
        return false
      }
    },
  }
}
