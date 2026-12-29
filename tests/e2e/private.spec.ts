/**
 * Private items and My / Chamber schedule, in a signed-in chamber.
 *
 * The static test build cannot reach Supabase, so these tests use the app's Playwright-only fake chamber server
 * (src/lib/cloud/e2eCloud.ts): an init script sets `window.__lbE2ECloud` and seeds the sample practice as the
 * chamber's shared rows in localStorage. The app then runs its real sync engine and private store against it.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { buildSamplePractice } from '../fixtures/samplePractice';
import { splitDb } from '../../src/lib/cloud/split';
import type { Plan } from '../../src/lib/plans';
import { expect, test } from './fixtures';

async function signInFake(page: Page, plan: Plan, me = 'm1') {
  const db = buildSamplePractice();
  const { data, billing } = splitDb(db);
  const members = db.chamber.members.map((m) => ({ user_id: m.id, role: m.role, name: m.name, email: m.email }));
  const cfg = { userId: me, email: `${me}@example.pk`, chamber: { id: 'ch1', name: db.chamber.name, plan }, members };
  await page.addInitScript(
    ({ cfg, data, billing }) => {
      (window as unknown as { __lbE2ECloud: unknown }).__lbE2ECloud = cfg;
      const put = (k: string, v: unknown) => {
        if (!window.localStorage.getItem(k)) window.localStorage.setItem(k, JSON.stringify(v));
      };
      put('lb.e2e.server.ch1.data', { data, version: 1 });
      put('lb.e2e.server.ch1.billing', { data: billing, version: 1 });
    },
    { cfg, data, billing },
  );
}

const serverRow = (page: Page) => page.evaluate(() => window.localStorage.getItem('lb.e2e.server.ch1.data') ?? '');
const privateRow = (page: Page) => page.evaluate(() => window.localStorage.getItem('lb.e2e.server.private.m1.ch1') ?? '');

test('a task added with "Share with chamber" off shows "Only you" and never reaches the chamber copy', async ({ page }) => {
  await signInFake(page, 'chamber');
  await page.goto('/app/tasks/');
  await page.getByRole('button', { name: 'Add task' }).click();
  await page.getByLabel('What needs doing').fill('Private errand for the senior');
  const share = page.getByRole('switch', { name: 'Share with chamber' });
  await expect(share).toBeChecked(); // shared unless the person chooses
  await share.uncheck();
  await expect(page.getByText('Only you can see this.')).toBeVisible();
  await page.getByRole('button', { name: /^Add$|Add task$/ }).last().click();

  const row = page.getByRole('listitem').filter({ hasText: 'Private errand for the senior' });
  await expect(row.getByText('Only you', { exact: true })).toBeVisible();

  // A shared task, for contrast, has no badge.
  await expect(page.getByRole('listitem').filter({ hasText: 'Prepare written arguments' }).getByText('Only you', { exact: true })).toHaveCount(0);

  await expect.poll(() => privateRow(page), { timeout: 10_000 }).toContain('Private errand for the senior');
  expect(await serverRow(page)).not.toContain('Private errand for the senior');

  // Still there, and still private, after a reload.
  await page.reload();
  await expect(page.getByRole('listitem').filter({ hasText: 'Private errand for the senior' }).getByText('Only you', { exact: true })).toBeVisible();
});

test('the sharing switch and schedule toggle pass the accessibility checks', async ({ page }) => {
  await signInFake(page, 'chamber');
  await page.goto('/app/tasks/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByRole('switch', { name: 'Share with chamber' })).toBeVisible();
  const a = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(a.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);

  await page.goto('/app/today/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('radio', { name: 'My schedule' })).toBeAttached();
  const b = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(b.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
});

test('Today: "My schedule" shows only my hearings, "Chamber schedule" shows everyone’s, and the choice is remembered', async ({ page }) => {
  await signInFake(page, 'chamber');
  await page.goto('/app/today/');
  const hearings = page.locator('section').filter({ has: page.getByRole('heading', { name: /Today.s hearings/ }) });
  // Chamber schedule (the default): Ayesha's cases and Bilal's.
  await expect(page.getByRole('radio', { name: 'Chamber schedule' })).toBeChecked();
  await expect(hearings.getByText('Fatima Bibi v. Kamran Ali (Maintenance)')).toBeVisible();
  await expect(hearings.getByText('Muhammad Usman v. The State')).toBeVisible();

  await page.getByText('My schedule', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'My schedule' })).toBeChecked();
  await expect(hearings.getByText('Fatima Bibi v. Kamran Ali (Maintenance)')).toHaveCount(0); // assigned only to Bilal
  await expect(hearings.getByText('Muhammad Usman v. The State')).toBeVisible();
  await expect(hearings.getByText('Zahid Traders v. Federation of Pakistan')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('radio', { name: 'My schedule' })).toBeChecked();
  await expect(hearings.getByText('Fatima Bibi v. Kamran Ali (Maintenance)')).toHaveCount(0);
});

test('Dashboard: the schedule toggle filters today’s hearings; a private case shows only in My schedule', async ({ page }) => {
  await signInFake(page, 'chamber');
  await page.goto('/app/cases/');
  await page.getByRole('button', { name: 'Add case' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add case' });
  await dialog.getByLabel('Case title').fill('Confidential v. Someone');
  await dialog.getByLabel('Court').selectOption('lhc');
  const today = await page.evaluate(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date()));
  await dialog.getByLabel('Next hearing').fill(today);
  await dialog.getByRole('switch', { name: 'Share with chamber' }).uncheck();
  await dialog.getByRole('button', { name: /save/i }).click();
  await expect(page.getByRole('link', { name: 'Confidential v. Someone' }).first()).toBeVisible();

  await page.goto('/app/');
  const card = page.locator('section').filter({ has: page.getByRole('heading', { name: /Today.s hearings/i }) });
  await expect(page.getByRole('radio', { name: 'Chamber schedule' })).toBeChecked();
  await expect(card.getByText('Fatima Bibi v. Kamran Ali (Maintenance)')).toBeVisible();
  await expect(card.getByText('Confidential v. Someone')).toHaveCount(0);

  await page.getByText('My schedule', { exact: true }).click();
  await expect(card.getByText('Confidential v. Someone')).toBeVisible();
  await expect(card.getByText('Only you', { exact: true })).toBeVisible();
  await expect(card.getByText('Fatima Bibi v. Kamran Ali (Maintenance)')).toHaveCount(0);

  await expect.poll(() => privateRow(page), { timeout: 10_000 }).toContain('Confidential v. Someone');
  expect(await serverRow(page)).not.toContain('Confidential v. Someone');
});

test('a firm says "Share with firm" and "Firm schedule"', async ({ page }) => {
  await signInFake(page, 'firm');
  await page.goto('/app/today/');
  await expect(page.getByRole('radio', { name: 'Firm schedule' })).toBeChecked();
  await page.goto('/app/tasks/');
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByRole('switch', { name: 'Share with firm' })).toBeChecked();
});

test('solo: no schedule toggle and no sharing switch', async ({ page }) => {
  await signInFake(page, 'solo');
  await page.goto('/app/today/');
  await expect(page.getByRole('heading', { name: /Today.s hearings/ })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'My schedule' })).toHaveCount(0);
  await page.goto('/app/');
  await expect(page.getByRole('heading', { name: /Today.s hearings/i })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'My schedule' })).toHaveCount(0);
  await page.goto('/app/tasks/');
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByLabel('What needs doing')).toBeVisible();
  await expect(page.getByRole('switch')).toHaveCount(0);
});

test('a practice on this device (not signed in): no schedule toggle and no sharing switch', async ({ page }) => {
  await page.goto('/app/today/');
  await expect(page.getByRole('heading', { name: /Today.s hearings/ })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'My schedule' })).toHaveCount(0);
  await page.goto('/app/tasks/');
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByLabel('What needs doing')).toBeVisible();
  await expect(page.getByRole('switch')).toHaveCount(0);
});
