import process from 'node:process'
import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:1431/admin/'

export default defineConfig({
  testDir: './e2e',
  outputDir: './node_modules/.cache/playwright-admin',
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
  },
  webServer: {
    command: 'bun run dev --host 127.0.0.1 --port 1431',
    url: baseURL,
    env: { ADMIN_PROXY_TARGET: 'http://127.0.0.1:1' },
  },
})
