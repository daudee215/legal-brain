import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  // Case Law and the full statutes load megabytes of data from one local server: with a browser per CPU core
  // (32 here) they starve each other and time out at random. Eight at a time, and 15 s to appear, is steady.
  workers: 8,
  expect: { timeout: 15_000 },
  use: { baseURL: 'http://localhost:4173' },
  webServer: {
    command: 'npx serve out -l 4173',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
