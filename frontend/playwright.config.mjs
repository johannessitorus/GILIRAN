import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:5174',
    actionTimeout: 12_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `"${process.execPath}" node_modules/vite/bin/vite.js --host localhost --port 5174 --strictPort`,
    url: 'http://localhost:5174',
    env: { GILIRAN_E2E_API_URL: 'http://127.0.0.1:8002' },
    reuseExistingServer: process.env.GILIRAN_E2E_REUSE_SERVER === '1',
    timeout: 90_000,
  },
  projects: [
    { name: 'frontend', testMatch: 'frontend.spec.mjs' },
    { name: 'local', testMatch: 'workflow.spec.mjs' },
  ],
})
