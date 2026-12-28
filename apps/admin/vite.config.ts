import process from 'node:process'
import vue from '@vitejs/plugin-vue'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['VITE_APP_SERVER_URL', 'ADMIN_PROXY_TARGET'])
  const target = env.ADMIN_PROXY_TARGET || env.VITE_APP_SERVER_URL || 'http://127.0.0.1:8080'
  const proxy = { '/api/admin': { target, changeOrigin: true } }

  return {
    base: '/admin/',
    plugins: [vue()],
    server: { port: 1421, strictPort: true, proxy },
    preview: { port: 4174, proxy },
  }
})
