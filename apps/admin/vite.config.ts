import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'

const root = fileURLToPath(new URL('./src', import.meta.url))
const envDir = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, ['VITE_APP_SERVER_URL', 'VITE_APP_VERSION', 'ADMIN_PROXY_TARGET'])
  const target = env.ADMIN_PROXY_TARGET || env.VITE_APP_SERVER_URL || 'http://127.0.0.1:8080'
  const proxy = { '/api/admin': { target, changeOrigin: true }, '/image/avatars/': { target, changeOrigin: true } }

  return {
    root,
    envDir,
    define: { 'import.meta.env.ADMIN_DEV_HOST': JSON.stringify(mode === 'development' ? new URL(target).host : '') },
    base: '/admin/',
    resolve: { alias: { '~': root } },
    build: { outDir: '../dist', emptyOutDir: true },
    plugins: [
      vue(),
      {
        name: 'admin-release',
        transformIndexHtml() {
          return [{ tag: 'meta', attrs: { name: 'trip-scheduler-release', content: env.VITE_APP_VERSION || 'dev' } }]
        },
      },
    ],
    server: { port: 1421, strictPort: true, proxy },
    preview: { port: 4174, proxy },
  }
})
