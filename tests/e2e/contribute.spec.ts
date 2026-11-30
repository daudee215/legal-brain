/**
 * Law Books → "Add to the library": a lawyer uploads a judgment, it waits for review, duplicates are refused,
 * and once approved it shows to everyone with the credits earned. Uses the Playwright-only fake chamber
 * server (src/lib/cloud/e2eCloud.ts); the admin decision is written straight into that fake server.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { buildSamplePractice } from '../fixtures/samplePractice';
import { splitDb } from '../../src/lib/cloud/split';
import { expect, test } from './fixtures';

async function signInFake(page: Page, me = 'm1') {
  const db = buildSamplePractice();
  const { data, billing } = splitDb(db);
  const members = db.chamber.members.map((m) => ({ user_id: m.id, role: m.role, name: m.name, email: m.email }));
  const cfg = { userId: me, email: `${me}@example.pk`, chamber: { id: 'ch1', name: db.chamber.name, plan: 'chamber' }, members };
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

const PDF = { name: 'bail-order.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% test order\n%%EOF\n') };

async function addJudgment(page: Page, title = 'Ali Raza v. The State, Cr. Bail 123/2025') {
  await page.getByRole('button', { name: 'Add to the library' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add to the shared library' });
  await dialog.getByLabel('Parties and case number').fill(title);
  await dialog.getByLabel('Court', { exact: true }).fill('Sindh High Court');
  await dialog.getByLabel('PDF file').setInputFiles(PDF);
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Send for review' }).click();
  return dialog;
}

test('a lawyer adds a judgment, it is reviewed, then everyone sees it', async ({ page }) => {
  await signInFake(page);
  await page.goto('/app/library/');
  await expect(page.getByRole('heading', { name: 'Added by lawyers' })).toBeVisible();

  // Nothing ticked: the form explains what is missing and sends nothing.
  await page.getByRole('button', { name: 'Add to the library' }).click();
  const empty = page.getByRole('dialog', { name: 'Add to the shared library' });
  await empty.getByRole('button', { name: 'Send for review' }).click();
  await expect(empty.getByRole('alert')).toContainText('Choose a PDF file.');
  await expect(empty.getByRole('alert')).toContainText('Tick the box');
  await empty.getByRole('button', { name: 'Cancel' }).click();

  const dialog = await addJudgment(page);
  await expect(dialog).toBeHidden();
  const mine = page.getByTestId('my-upload');
  await expect(mine).toHaveCount(1);
  await expect(mine).toContainText('Waiting for review');

  // The same file again is refused as a duplicate.
  const again = await addJudgment(page, 'A different title for the same file');
  await expect(again.getByRole('alert')).toContainText('already in the library or waiting for review');
  await again.getByRole('button', { name: 'Cancel' }).click();

  // An admin approves it (on the fake server).
  await page.evaluate(() => {
    const k = 'lb.e2e.server.librarySubmissions';
    const rows = JSON.parse(window.localStorage.getItem(k) ?? '[]') as Record<string, unknown>[];
    window.localStorage.setItem(k, JSON.stringify(rows.map((r) => ({ ...r, status: 'approved', credits: 5, reviewed_at: new Date().toISOString() }))));
  });
  await page.reload();
  await expect(page.getByTestId('my-upload')).toContainText('Published · +5 credits');
  await expect(page.getByText('Credits earned: 5')).toBeVisible();
  await expect(page.getByTestId('community-entry')).toContainText('Ali Raza v. The State');

  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations).toEqual([]);
});

test('another lawyer sees approved uploads but not someone else’s pending ones', async ({ page }) => {
  await page.addInitScript(() => {
    const k = 'lb.e2e.server.librarySubmissions';
    if (window.localStorage.getItem(k)) return;
    const base = { user_id: 'someone', kind: 'statute', issuer: 'Government of Sindh', basis: 'government', source_url: '', note: '', file_bytes: 10, review_note: '', created_at: '2026-11-30T00:00:00Z' };
    window.localStorage.setItem(
      k,
      JSON.stringify([
        { ...base, id: 'a', title: 'Sindh Example Act 2020', file_path: 'someone/a.pdf', sha256: 'a'.repeat(64), status: 'approved', credits: 10 },
        { ...base, id: 'b', title: 'Pending Example Rules', file_path: 'someone/b.pdf', sha256: 'b'.repeat(64), status: 'pending', credits: 0 },
      ]),
    );
  });
  await signInFake(page, 'm2');
  await page.goto('/app/library/');
  await expect(page.getByTestId('community-entry')).toHaveCount(1);
  await expect(page.getByTestId('community-entry')).toContainText('Sindh Example Act 2020');
  await expect(page.getByText('Pending Example Rules')).toHaveCount(0);
  await expect(page.getByTestId('my-uploads')).toHaveCount(0);
});
