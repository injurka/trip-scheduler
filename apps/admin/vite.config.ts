import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'

const root = fileURLToPath(new URL('./src', import.meta.url))
const envDir = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, ['VITE_APP_SERVER_URL', 'ADMIN_PROXY_TARGET'])
  const target = env.ADMIN_PROXY_TARGET || env.VITE_APP_SERVER_URL || 'http://127.0.0.1:8080'
  const proxy = { '/api/admin': { target, changeOrigin: true } }

  return {
    root,
    envDir,
    base: '/admin/',
    resolve: { alias: { '~': root } },
    build: { outDir: '../dist', emptyOutDir: true },
    plugins: [vue()],
    server: { port: 1421, strictPort: true, proxy },
    preview: { port: 4174, proxy },
  }
})
