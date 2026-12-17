import { defineConfig } from '@playwright/test'

// Smoke test (PRD 9): dev login, open each page, export one CSV. Needs a running backend with dev login enabled and seed data.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: { baseURL: 'http://localhost:5173', acceptDownloads: true },
  webServer: { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: true },
})
