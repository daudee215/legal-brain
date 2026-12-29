import { pktIso, todayKey } from '../../src/lib/dates';
import { nextCourtDay } from '../../src/lib/reminders';
import { buildSamplePractice, PRACTICE_KEY, savedSamplePractice } from '../fixtures/samplePractice';
import { expect, test } from './fixtures';

test('recording an outcome on Today saves on this device and survives a reload', async ({ page }) => {
  await page.goto('/app/today/');
  await page.getByRole('button', { name: 'Record outcome' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Record outcome' });
  await dialog.getByRole('button', { name: '+14 days' }).click();
  await dialog.getByLabel('Proceedings').fill('Adjourned on request of the respondent.');
  await dialog.getByRole('button', { name: 'Save outcome' }).click();
  await expect(dialog.getByText('Saved')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Outcome recorded').first()).toBeVisible();
  // Not signed in: the banner says the practice lives only in this browser.
  await expect(page.getByText(/saved only in this browser/)).toBeVisible();
});

test('"Send next" opens WhatsApp for the same client it marks as reminded', async ({ page, context }) => {
  // Two clients on the day the card is about: tomorrow, or Monday when tomorrow is a Sunday.
  const db = buildSamplePractice();
  for (const c of db.cases) if (c.id === 'k4' || c.id === 'k5') c.nextHearing = pktIso(nextCourtDay(todayKey()), c.id === 'k4' ? '09:30' : '11:00');
  await page.addInitScript(({ key, raw }) => window.localStorage.setItem(key, raw), { key: PRACTICE_KEY, raw: savedSamplePractice(db) });
  await context.route('https://wa.me/**', (r) => r.fulfill({ contentType: 'text/html', body: 'WhatsApp' })); // nothing leaves this computer
  const numbers: Record<string, string> = { '923332223344': 'Sana Iqbal', '923459988776': 'Haji Abdul Ghafoor' };

  await page.goto('/app/today/');
  const card = page.locator('#reminders');
  const opened: string[] = [];
  for (const count of ['1 of 2 reminded', '2 of 2 reminded']) {
    const [tab] = await Promise.all([context.waitForEvent('page'), card.getByRole('link', { name: 'Send next' }).click()]);
    await tab.waitForURL(/^https:\/\/wa\.me\//);
    const name = numbers[new URL(tab.url()).pathname.slice(1)];
    await tab.close();
    opened.push(name);
    await expect(card.getByText(count)).toBeVisible();
    await expect(card.getByRole('listitem').filter({ hasText: name }).getByText('Reminded', { exact: true })).toBeVisible();
  }
  expect(opened.sort()).toEqual(['Haji Abdul Ghafoor', 'Sana Iqbal']);
});

test('pasted cause-list text finds the case with its serial number', async ({ page }) => {
  await page.goto('/app/cause-list/');
  await page.getByRole('button', { name: 'Or paste the cause-list text' }).click();
  await page.getByLabel('Cause-list text').fill('COURT NO. 21\nBefore: Single Bench-IX\n15. WP No.30112 of 2026 Zahid Traders v. Federation of Pakistan');
  await page.getByRole('button', { name: 'Find my cases' }).click();
  await expect(page.getByText('Zahid Traders v. Federation of Pakistan').first()).toBeVisible();
  await expect(page.getByText(/Sr\.?\s*15/).first()).toBeVisible();
});

test('Urdu switches the app to right-to-left and back', async ({ page }) => {
  await page.goto('/app/');
  await page.getByRole('button', { name: 'Switch to Urdu' }).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ur');
  await page.goto('/');
  await expect(page.locator('html')).not.toHaveAttribute('dir', 'rtl');
});
