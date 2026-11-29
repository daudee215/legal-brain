/**
 * Playwright `test` with the TEST-ONLY sample practice on this device.
 *
 * Before any page script runs, the sample practice (tests/fixtures/samplePractice.ts, dated relative to
 * today) is written to localStorage in store.ts's saved format — only if nothing is saved yet, so a test
 * that edits and reloads keeps its changes. Tests about the fresh, empty experience opt out with
 * `test.use({ samplePractice: false })`.
 */
import { expect, test as base } from '@playwright/test';
import { PRACTICE_KEY, savedSamplePractice } from '../fixtures/samplePractice';

export const test = base.extend<{ samplePractice: boolean }>({
  samplePractice: [true, { option: true }],
  context: async ({ context, samplePractice }, provide) => {
    if (samplePractice) {
      await context.addInitScript(
        ({ key, raw }) => {
          try {
            if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, raw);
          } catch {
            /* storage blocked: the page shows an empty practice */
          }
        },
        { key: PRACTICE_KEY, raw: savedSamplePractice() },
      );
    }
    await provide(context);
  },
});

export { expect };
