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
  // These tests share one demo school, so files that change records run after the ones that only read them.
  projects: [
    { name: 'fresh-data', testMatch: /fresh-data\.setup/, teardown: 'tidy-up' },
    { name: 'tidy-up', testMatch: /fresh-data\.setup/ },
    { name: 'ringing', testMatch: /ringing\.spec/, dependencies: ['login'] },
    { name: 'login', testMatch: /login\.spec/, dependencies: ['fresh-data'] },
    { name: 'finance', testMatch: /finance\.spec/, dependencies: ['login'] },
    { name: 'calls', testMatch: /calls\.spec/, dependencies: ['login'] },
    { name: 'assistant', testMatch: /assistant\.spec/, dependencies: ['login'] },
    { name: 'joining', testMatch: /joining\.spec/, dependencies: ['login'] },
    { name: 'cover', testMatch: /cover\.spec/, dependencies: ['login'] },
    { name: 'admissions', testMatch: /admissions\.spec/, dependencies: ['login'] },
    // The parent's results and meetings, away from the call tests, which use the same parent.
    { name: 'results', testMatch: /results\.spec/, dependencies: ['login'] },
    { name: 'quiet-office', testMatch: /quiet-office\.setup/, dependencies: ['ringing', 'calls', 'finance', 'assistant', 'joining', 'attendance', 'cover', 'admissions', 'results'] },
    // Two windows with pretend microphones. The same parent is used by the call tests, so it waits for them.
    { name: 'live', testMatch: /live\.spec/, dependencies: ['quiet-office'], use: { launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } } },
    { name: 'live-laptop', testMatch: /live-laptop\.spec/, dependencies: ['live'], use: { launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } } },
    { name: 'attendance', testMatch: /attendance\.spec/, dependencies: ['login'] },
    // Opens and closes office windows, so no other office may be open. That is why it runs alone.
    { name: 'online', testMatch: /online\.spec/, dependencies: ['evals'] },
    // Replaces every record, so it runs after the ones above.
    { name: 'reset', testMatch: /reset\.spec/, dependencies: ['ringing', 'finance', 'calls', 'assistant', 'joining', 'live-laptop', 'attendance'] },
    { name: 'evals', testMatch: /evals\.spec/, dependencies: ['reset'] },
    // Changes many records, so it runs after the tests that count them.
    { name: 'review', testMatch: /review\.spec/, dependencies: ['online'] },
    // One test here has a line that can't pass yet (see PROGRESS.md), so nothing waits for it.
    { name: 'families', testMatch: /families\.spec/, dependencies: ['review'] },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : { command: 'npm run dev -- -p 3100', url: `${baseURL}/api/health`, reuseExistingServer: true, timeout: 60_000 },
})
