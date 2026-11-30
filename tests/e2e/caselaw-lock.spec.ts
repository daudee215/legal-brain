/**
 * Locked judgment texts (scripts/lock-caselaw.mjs): the reader fetches the judgment's key for a signed-in lawyer
 * and opens it; signed out it asks to sign in; at the daily limit it says so. The locked file and the key service
 * are stood in with page.route, so nothing leaves the browser.
 */
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { b64, judgmentKey, lockJson } from '../../scripts/lib/caselaw-lock.mjs';
import { expect, test } from './fixtures';

const MASTER = 'cd'.repeat(32);
const ID = 'shc-335259';
const plain = readFileSync(`public/caselaw/shc/${ID}.json`, 'utf8');

async function serveLocked(page: Page, keyStatus = 200) {
  const key = await judgmentKey(MASTER, ID);
  const locked = await lockJson(key, plain);
  await page.route(`**/caselaw/shc/${ID}.json`, (r) => r.fulfill({ json: locked }));
  let calls = 0;
  await page.route('**/__e2e/functions/v1/caselaw-key', (r) => {
    calls++;
    return keyStatus === 200 ? r.fulfill({ json: { keys: { [ID]: b64(key) } } }) : r.fulfill({ status: keyStatus, json: { error: 'limit' } });
  });
  return () => calls;
}

async function signInFake(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __lbE2ECloud: unknown }).__lbE2ECloud = {
      userId: 'm1',
      email: 'm1@example.pk',
      chamber: { id: 'ch1', name: 'Test Chamber', plan: 'solo' },
      members: [{ user_id: 'm1', role: 'senior', name: 'Test Lawyer', email: 'm1@example.pk' }],
    };
  });
}

test('a signed-in lawyer opens a locked judgment, and reopening it needs no new key', async ({ page }) => {
  await signInFake(page);
  const calls = await serveLocked(page);
  await page.goto(`/app/case-law/read/?id=${ID}`);
  await expect(page.getByText('dismissed as not pressed').first()).toBeVisible();
  expect(calls()).toBe(1);
  await page.reload();
  await expect(page.getByText('dismissed as not pressed').first()).toBeVisible();
  expect(calls()).toBe(1);
});

test('signed out, a locked judgment asks to sign in', async ({ page }) => {
  await serveLocked(page);
  await page.goto(`/app/case-law/read/?id=${ID}`);
  await expect(page.getByText('Sign in to read this judgment')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login/');
  await expect(page.getByText('dismissed as not pressed')).toHaveCount(0);
});

test('at the daily limit the reader says to try tomorrow', async ({ page }) => {
  await signInFake(page);
  await serveLocked(page, 429);
  await page.goto(`/app/case-law/read/?id=${ID}`);
  await expect(page.getByText('most judgments allowed for today')).toBeVisible();
});
