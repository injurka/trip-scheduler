/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_APP_SERVER_URL: string
  readonly VITE_TELEMETRY_ENABLED?: string
  readonly VITE_MOCK_API?: string
  readonly VITE_APP_CLIENT_URL?: string
  readonly VITE_APP_REQUEST_THROTTLE: boolean
  readonly VITE_MAPTILER_KEY?: string
  readonly VITE_VAPID_PUBLIC_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown
    __TAURI__?: unknown
  }
  const __APP_VERSION__: string
}

export { }
