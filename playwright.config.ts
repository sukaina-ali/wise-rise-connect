import { defineConfig } from '@playwright/test'

// Set BASE_URL to run the same checks against the live site.
const baseURL = process.env.BASE_URL ?? 'http://localhost:3100'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  expect: { timeout: 15_000 },
  workers: 3,
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL, channel: 'chrome', screenshot: 'only-on-failure' },
  webServer: process.env.BASE_URL
    ? undefined
    : { command: 'npm run dev -- -p 3100', url: `${baseURL}/api/health`, reuseExistingServer: true, timeout: 60_000 },
})
