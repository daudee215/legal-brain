import { expect, test } from './fixtures';

test('the court fee calculator works out the Islamabad fee from the federal scale', async ({ page }) => {
  await page.goto('/app/tasks/?tab=calculator');
  await page.getByLabel('Where are you filing?').selectOption('ict');
  await page.getByLabel('What are you filing?').selectOption('plaint');
  await page.getByLabel('Value of the subject-matter (Rs)').fill('50000');
  await expect(page.getByText('Rs 1,175', { exact: true })).toBeVisible();
  await page.getByLabel('Value of the subject-matter (Rs)').fill('5000000');
  await expect(page.getByText('The Rs 3,000 maximum applies.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Official text/ })).toHaveAttribute('href', /pakistancode\.gov\.pk/);
});

test('a template links to the provisions it rests on', async ({ page }) => {
  await page.goto('/app/drafting/t-pre-arrest-bail/');
  const link = page.getByRole('link', { name: 'CrPC S. 498' });
  await expect(link).toHaveAttribute('href', '/app/laws/crpc-1898/#s-498');
  await link.click();
  await expect(page).toHaveURL(/\/app\/laws\/crpc-1898\/#s-498/);
  await expect(page.getByText('Power to direct admission to bail or reduction of bail').first()).toBeVisible();
});

test('the court fee calculator works out the KP fee, its minimum and the Rs 25,000 abolition', async ({ page }) => {
  await page.goto('/app/tasks/?tab=calculator');
  await page.getByLabel('Where are you filing?').selectOption('kp');
  await expect(page.getByText(/Sindh and Balochistan are not covered yet/)).toBeVisible();
  await page.getByLabel('What are you filing?').selectOption('appeal');
  await page.getByLabel('Value of the subject-matter (Rs)').fill('4000');
  await expect(page.getByText('Rs 500', { exact: true })).toBeVisible();
  await expect(page.getByText('The Rs 500 minimum applies.')).toBeVisible();
  await expect(page.getByText(/Court Fees \(Abolition\) Ordinance, 1978, s\.2\(b\)/)).toBeVisible();
  await page.getByLabel('Value of the subject-matter (Rs)').fill('100000');
  await expect(page.getByText('Rs 7,500', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /Official text/ })).toHaveAttribute('href', /kpcode\.kp\.gov\.pk/);
});

test('the limitation calculator groups remedies and counts a period in months', async ({ page }) => {
  await page.goto('/app/tasks/?tab=calculator');
  const remedy = page.locator('select:has(option[value="suit-possession-s9"])').first();
  await expect(remedy.locator('optgroup')).toHaveCount(3);
  await remedy.selectOption('suit-possession-s9');
  await expect(page.getByText(/Limitation Act 1908, Art\. 3 · Runs from: When the dispossession occurs/)).toBeVisible();
  await page.getByLabel('Date the period starts').fill('2026-03-15');
  await expect(page.getByText(/184 days from/)).toBeVisible();
  await expect(page.getByLabel('Days spent obtaining copies (s.12)')).toHaveCount(0);
});

test('in Urdu, templates and remedies show their Urdu names, with the English title kept', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('lb.lang', 'ur'));
  await page.goto('/app/drafting/');
  await page.getByLabel('ٹیمپلیٹس تلاش کریں').fill('خلع');
  const card = page.getByRole('link', { name: 'دعویٰ تنسیخِ نکاح (بشمول خلع)' });
  await expect(card).toBeVisible();
  await expect(page.getByText('Suit for Dissolution of Marriage (including Khula)')).toBeVisible();
  await card.click();
  await expect(page.getByRole('heading', { name: 'دعویٰ تنسیخِ نکاح (بشمول خلع)' })).toBeVisible();

  await page.goto('/app/tasks/?tab=calculator');
  await expect(page.getByText('میعاد کا حساب')).toBeVisible();
  const remedy = page.locator('select:has(option[value="suit-possession-s9"])').first();
  await remedy.selectOption('suit-possession-s9');
  await expect(remedy.locator('option[value="suit-possession-s9"]')).toHaveText('دعویٰ قبضہ زیرِ دفعہ 9 قانونِ دادرسیِ خاص (بے دخلی) — 6 ماہ');
  await expect(page.getByText('دائر کرنے کی آخری تاریخ')).toBeVisible();
});
