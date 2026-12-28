export const TOKEN_KEY = 'auth_token'
export const REFRESH_TOKEN_KEY = 'auth_refresh_token'
export const USER_KEY = 'auth_user'

/** Browsers may deny access to the storage object itself, including on guest startup. */
export function readAuthValue(key: typeof TOKEN_KEY | typeof REFRESH_TOKEN_KEY | typeof USER_KEY): string | null {
  try {
    return localStorage.getItem(key)
  }
  catch {
    return null
  }
}
