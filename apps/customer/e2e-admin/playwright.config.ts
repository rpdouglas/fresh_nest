// Admin E2E harness (P3-E43 — replaces brittle P3-E33 desktop pixel snapshots, closing F20).
// Run with `npm run test:admin-visual` from apps/customer: starts Firestore + Auth emulators,
// seeds them, serves the real admin UI on :5180, and runs behavioural, a11y, responsive
// overflow, deep-link, and Manager role-isolation tests.
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  outputDir: './test-results',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:5180',
    locale: 'en-CA',
    timezoneId: 'America/Toronto',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: 'npx vite --config e2e-admin/vite.config.ts',
    cwd: '..',
    url: 'http://localhost:5180',
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
