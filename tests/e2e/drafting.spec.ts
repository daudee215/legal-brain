/**
 * Drafting → "Upload your template": a lawyer's own draft becomes a fill-in template that fills and
 * exports like the built-in ones; in a chamber it can be private or shared; only Wakeel Pro admins can
 * publish it to every user. Chamber tests use the Playwright-only fake chamber server (src/lib/cloud/e2eCloud.ts).
 */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { buildSamplePractice } from '../fixtures/samplePractice';
import { sampleDocx } from '../fixtures/docx';
import { splitDb } from '../../src/lib/cloud/split';
import { expect, test } from './fixtures';

const DRAFT = [
  'IN THE COURT OF [Name of Court]',
  '',
  '[Name of petitioner] ......... Petitioner',
  'VERSUS',
  'The State ......... Respondent',
  '',
  'FIR No. ______ Police Station ________',
  '',
  'PETITION FOR BAIL',
  '',
  'That Ali Raza is innocent and Ali Raza has no previous record.',
  '',
  'Through',
  '{{advocate}}',
].join('\r\n');

const txt = (text = DRAFT) => ({ name: 'bail-petition.txt', mimeType: 'text/plain', buffer: Buffer.from(text, 'utf8') });

async function signInFake(page: Page, opts: { me?: string; admin?: boolean } = {}) {
  const me = opts.me ?? 'm1';
  const db = buildSamplePractice();
  const { data, billing } = splitDb(db);
  const members = db.chamber.members.map((m) => ({ user_id: m.id, role: m.role, name: m.name, email: m.email }));
  const cfg = { userId: me, email: `${me}@example.pk`, chamber: { id: 'ch1', name: db.chamber.name, plan: 'chamber' }, members, admin: !!opts.admin };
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
const privateRow = (page: Page, me = 'm1') => page.evaluate((me) => window.localStorage.getItem(`lb.e2e.server.private.${me}.ch1`) ?? '', me);

async function uploadTxt(page: Page, text?: string) {
  await page.goto('/app/drafting/');
  await page.getByRole('link', { name: 'Upload your template' }).click();
  await expect(page.getByText('Upload only drafts you wrote or have the right to share.')).toBeVisible();
  await page.getByLabel('Word (.docx) or text (.txt) file').setInputFiles(txt(text));
}

test('upload a .txt draft → review the fields → save → fill → download the PDF', async ({ page }) => {
  await uploadTxt(page);

  // The blanks found: brackets, underscores and an existing {{placeholder}}; dot leaders to "Petitioner" stay text.
  await expect(page.getByText('5 fields found')).toBeVisible();
  const names = page.getByRole('textbox', { name: /^Name of field \d+$/ });
  await expect(names).toHaveCount(5);
  expect(await names.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toEqual(['Name of Court', 'Name of petitioner', 'FIR No.', 'Police Station', 'Advocate']);

  // Rename one, remove one (its blank goes back into the text).
  await page.getByRole('textbox', { name: 'Name of field 1' }).fill('Court');
  await page.getByRole('button', { name: 'Remove field Police Station' }).click();
  await expect(page.getByTestId('template-preview')).toContainText('Police Station ________');

  // Select words in the preview → "Make this a field" (every place they appear) → merge it with the petitioner.
  await page.evaluate(() => {
    const box = document.querySelector('[data-testid="template-preview"]')!;
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const i = n.textContent!.indexOf('Ali Raza');
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + 'Ali Raza'.length);
      const sel = window.getSelection()!;
      sel.removeAllRanges();
      sel.addRange(r);
      return;
    }
  });
  await expect(page.getByLabel('Text to turn into a field')).toHaveValue('Ali Raza');
  await page.getByRole('button', { name: 'Make this a field' }).click();
  await expect(page.getByText('5 fields found')).toBeVisible();
  await page.getByLabel('Same as another field (Ali Raza)').selectOption({ label: 'Name of petitioner' });
  await page.getByRole('button', { name: 'Merge Ali Raza' }).click();
  await expect(page.getByText('4 fields found')).toBeVisible();

  // Details, then save. A device practice: no sharing switch, and no "Publish" for anyone but app admins.
  await page.getByLabel('Title', { exact: true }).fill('My bail petition');
  await page.getByLabel('Category').selectOption('Criminal');
  await page.getByLabel('Court', { exact: true }).fill('Court of Session');
  await expect(page.getByRole('switch', { name: 'Share with chamber' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /publish/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save template' }).click();

  // The editor fills it exactly like a built-in template.
  await expect(page).toHaveURL(/\/app\/drafting\/use\/\?id=tpl_/);
  await expect(page.getByRole('heading', { level: 1, name: 'My bail petition' })).toBeVisible();
  await page.getByLabel('Court', { exact: true }).fill('SESSIONS COURT LAHORE');
  await page.getByLabel('Name of petitioner').fill('Bilal Ahmed');
  await page.getByLabel('FIR No.').fill('123/2026');
  const sheet = page.locator('.legal-sheet');
  await expect(sheet).toContainText('IN THE COURT OF SESSIONS COURT LAHORE');
  await expect(sheet).toContainText('Bilal Ahmed ......... Petitioner');
  await expect(sheet).toContainText('That Bilal Ahmed is innocent and Bilal Ahmed has no previous record.');
  await expect(sheet).toContainText('FIR No. 123/2026 Police Station ________');
  await expect(sheet).toContainText('[Advocate]');

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download PDF' }).click()]);
  expect(download.suggestedFilename()).toBe('My bail petition.pdf');
  const pdf = readFileSync((await download.path())!);
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');

  // Listed under "Your templates", still there after a reload; built-ins have no edit or delete.
  await page.goto('/app/drafting/');
  const mine = page.getByRole('region', { name: 'Your templates' });
  await expect(mine.getByRole('link', { name: 'My bail petition' })).toBeVisible();
  await expect(mine.getByText('Yours')).toBeVisible();
  await page.reload();
  await expect(mine.getByRole('link', { name: 'My bail petition' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Edit template Post-arrest Bail/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Publish / })).toHaveCount(0);

  // Edit its details, then delete it.
  await page.getByRole('button', { name: 'Edit template My bail petition' }).click();
  await page.getByRole('dialog').getByLabel('Title').fill('Bail petition (mine)');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(mine.getByRole('link', { name: 'Bail petition (mine)' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete template Bail petition (mine)' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(mine.getByRole('link', { name: 'Bail petition (mine)' })).toHaveCount(0);
});

test('a Word .docx draft is read on the device, with its list numbering', async ({ page }) => {
  await page.goto('/app/drafting/new/');
  await page.getByLabel('Word (.docx) or text (.txt) file').setInputFiles({
    name: 'Bail.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from(sampleDocx()),
  });
  await expect(page.getByText('5 fields found')).toBeVisible();
  const preview = page.getByTestId('template-preview');
  await expect(preview).toContainText('1. That the petitioner is innocent & has been falsely implicated.');
  await expect(preview).toContainText('(a) No previous record.');
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('Bail');
});

test('dark mode: the draft stays dark ink on white paper and passes the accessibility checks', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => window.localStorage.setItem('lb.theme', 'dark'));
  await page.goto('/app/drafting/t-bail/', { waitUntil: 'networkidle' });
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  const sheet = page.locator('.legal-sheet');
  await expect(sheet).not.toBeEmpty();
  const colours = await sheet.evaluate((el) => {
    const paper = el.closest('[data-testid="draft-paper"]')!;
    return { ink: getComputedStyle(el).color, paper: getComputedStyle(paper).backgroundColor };
  });
  expect(colours.paper).toBe('rgb(255, 255, 255)');
  // Dark ink: every channel well below the white paper (the light-mode ink is rgb(58, 42, 29)).
  const [r, g, b] = colours.ink.match(/\d+/g)!.map(Number);
  expect(Math.max(r, g, b)).toBeLessThan(100);
  const a = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(a.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
});

test('a pasted draft works too, and the review step passes the accessibility checks', async ({ page }) => {
  await page.goto('/app/drafting/new/', { waitUntil: 'networkidle' });
  const a = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(a.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  await page.getByLabel('Or paste the draft text').fill('Affidavit of [Name of deponent], dated ______.');
  await page.getByRole('button', { name: 'Use this text' }).click();
  await expect(page.getByText('2 fields found')).toBeVisible();
  const b = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(b.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  await page.goto('/app/drafting/', { waitUntil: 'networkidle' });
  const c = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(c.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
});

test('in a chamber: a template made with "Share with chamber" off stays private; non-admins never see "Publish"', async ({ page }) => {
  await signInFake(page);
  await uploadTxt(page, 'Vakalatnama for [Name of client]');
  await page.getByLabel('Title', { exact: true }).fill('Private vakalatnama');
  const share = page.getByRole('switch', { name: 'Share with chamber' });
  await expect(share).toBeChecked();
  await share.uncheck();
  await expect(page.getByRole('button', { name: /publish/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Private vakalatnama' })).toBeVisible();

  await page.goto('/app/drafting/');
  const card = page.getByRole('region', { name: 'Your templates' });
  await expect(card.getByText('Only you', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Publish / })).toHaveCount(0);
  await expect.poll(() => privateRow(page), { timeout: 10_000 }).toContain('Private vakalatnama');
  expect(await serverRow(page)).not.toContain('Private vakalatnama');
});

test('an app admin publishes a template to all users after confirming; other users then see it, without "Publish"', async ({ page, browser, baseURL }) => {
  await signInFake(page, { admin: true });
  await uploadTxt(page, 'Power of attorney for [Name of principal]');
  await page.getByLabel('Title', { exact: true }).fill('Standard power of attorney');
  await page.getByRole('button', { name: 'Save and publish to all Wakeel Pro users' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('will be visible to every Wakeel Pro user');
  await dialog.getByRole('button', { name: 'Publish to all users' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Standard power of attorney' })).toBeVisible();

  await page.goto('/app/drafting/');
  const mine = page.getByRole('region', { name: 'Your templates' });
  await expect(mine.getByText('Published', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Take Standard power of attorney down for all users' })).toBeVisible();
  // The admin's own templates can be (re)published from the list too.
  await expect(page.getByRole('button', { name: 'Publish Standard power of attorney to all Wakeel Pro users' })).toBeVisible();

  // A non-admin in another chamber (another browser, the same pretend server's published list) sees it as "Wakeel Pro", read-only.
  const published = await page.evaluate(() => window.localStorage.getItem('lb.e2e.server.sharedTemplates') ?? '[]');
  expect(published).toContain('Standard power of attorney');
  const ctx = await browser.newContext({ baseURL });
  const other = await ctx.newPage();
  await signInFake(other, { me: 'm2' });
  await other.addInitScript((rows) => window.localStorage.setItem('lb.e2e.server.sharedTemplates', rows), published);
  await other.goto('/app/drafting/');
  const shipped = other.getByRole('region', { name: 'Templates' });
  await expect(shipped.getByRole('link', { name: 'Standard power of attorney' })).toBeVisible();
  await expect(shipped.getByText('Wakeel Pro', { exact: true })).toBeVisible();
  await expect(other.getByRole('button', { name: /^Publish |^Take .* down|^Edit template Standard|^Delete template Standard/ })).toHaveCount(0);
  await shipped.getByRole('link', { name: 'Standard power of attorney' }).click();
  await other.getByLabel('Name of principal').fill('Sana Iqbal');
  await expect(other.locator('.legal-sheet')).toContainText('Power of attorney for Sana Iqbal');
  await ctx.close();
});

test('the 53 built-in templates can be searched and narrowed by area of law', async ({ page }) => {
  await page.goto('/app/drafting/');
  await expect(page.getByText('53 of 53 templates')).toBeVisible();
  await page.getByLabel('Search templates').fill('khula');
  await expect(page.getByText('1 of 53 templates')).toBeVisible();
  await page.getByRole('link', { name: 'Suit for Dissolution of Marriage (including Khula)' }).click();
  await expect(page.getByRole('heading', { name: 'Suit for Dissolution of Marriage (including Khula)' })).toBeVisible();
  await page.getByLabel('Date of Nikah').fill('2020-03-01');
  await expect(page.locator('.legal-sheet')).toContainText('married on 01.03.2020');
  await expect(page.locator('.legal-sheet')).toHaveAttribute('dir', 'auto');

  await page.goto('/app/drafting/');
  await page.getByLabel('Area of law').selectOption('Family');
  await expect(page.getByText('5 of 53 templates')).toBeVisible();
  await page.getByLabel('Search templates').fill('bail');
  await expect(page.getByText('No template matches.', { exact: false })).toBeVisible();
});

test('a long draft prints in full, over as many pages as it needs', async ({ page }) => {
  await page.goto('/app/drafting/t-writ/');
  const grounds = Array.from({ length: 40 }, (_, i) => `GROUND-${i + 1} That the impugned order was passed without notice and without hearing the petitioner,\nand is therefore liable to be set aside.`);
  await page.getByLabel('Grounds', { exact: true }).fill(grounds.join('\n'));
  await page.getByLabel('Advocate', { exact: true }).fill('Ayesha Khan');
  await expect(page.locator('.legal-sheet')).toContainText('GROUND-40');

  const task = getDocument({ data: new Uint8Array(await page.pdf({ format: 'A4' })), verbosity: 0 });
  const paper = await task.promise;
  expect(paper.numPages).toBeGreaterThan(1);
  let text = '';
  for (let p = 1; p <= paper.numPages; p++) for (const it of (await (await paper.getPage(p)).getTextContent()).items) if ('str' in it) text += it.str;
  await task.destroy();
  text = text.replace(/[^A-Za-z0-9]+/g, ''); // a PDF does not keep spaces and line ends as they were typed
  for (const words of ['GROUND1That', 'GROUND40That', 'PRAYER', 'AyeshaKhan']) expect(text).toContain(words);
});

test('a new template fills its blanks and links the rule it rests on', async ({ page }) => {
  await page.goto('/app/drafting/');
  await page.getByLabel('Search templates').fill('partition');
  await page.getByRole('link', { name: /Suit for Partition of Immovable Property/ }).click();
  await page.getByLabel('Who is in possession').fill('defendant No. 1');
  await expect(page.locator('.legal-sheet')).toContainText('the property is in the possession of defendant No. 1');
  await expect(page.getByRole('link', { name: /S\. 4/ }).first()).toHaveAttribute('href', '/app/laws/punjab-partition-2012/#s-4');
});
