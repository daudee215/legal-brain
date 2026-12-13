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
