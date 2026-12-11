import { defineConfig } from '@playwright/test';

/**
 * Play Store pictures (not a test suite): `npx playwright test -c playwright.screens.config.ts` with the dev
 * server running (npm run dev). Writes docs/play-store/*.png from the made-up sample practice.
 */
export default defineConfig({
  testDir: 'tests/screens',
  timeout: 90_000,
  workers: 1,
  use: { baseURL: 'http://localhost:3000', viewport: { width: 412, height: 732 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true },
});
