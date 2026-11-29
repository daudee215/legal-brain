import { expect, test } from './fixtures';

test('terms and privacy are linked from the site and signup, and switch to Urdu', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy/');
  await page.goto('/signup/');
  // Consent is a box that must be ticked, and its links open the documents.
  await expect(page.getByRole('checkbox', { name: /I agree to the Terms of Service and the Privacy Policy/ })).toHaveAttribute('required', '');
  await expect(page.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute('href', '/terms/');
  await page.goto('/terms/');
  await expect(page.getByRole('heading', { level: 1, name: 'Terms of Service' })).toBeVisible();
  await page.getByRole('button', { name: 'اردو میں پڑھیں' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'شرائطِ استعمال' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('link', { name: 'پرائیویسی پالیسی' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'پرائیویسی پالیسی' })).toBeVisible();
  await expect(page.getByText('سنگاپور').first()).toBeVisible();
});

test('your account page opens when not signed in and says nothing is stored online', async ({ page }) => {
  await page.goto('/app/account/');
  await expect(page.getByRole('heading', { name: 'Your account' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Download \(\.json\)/ })).toBeVisible();
  await expect(page.getByText(/not signed in, so nothing is stored online/)).toBeVisible();
});

test('the admin page refuses a practice that is not signed in', async ({ page }) => {
  await page.goto('/app/admin/');
  await expect(page.getByText('This page is only for the operator of Wakeel Pro.')).toBeVisible();
});

test('cookie and refund policies are public, linked from the footer, and say there is no tracking', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Cookie Policy' })).toHaveAttribute('href', '/cookies/');
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Refund Policy' })).toHaveAttribute('href', '/refunds/');
  await page.goto('/cookies/');
  await expect(page.getByRole('heading', { level: 1, name: 'Cookie Policy' })).toBeVisible();
  await expect(page.getByText(/we do not use advertising, analytics or tracking cookies/)).toBeVisible();
  await page.getByRole('link', { name: 'Refund Policy' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Refund Policy' })).toBeVisible();
  await page.getByRole('button', { name: 'اردو میں پڑھیں' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'رقم کی واپسی کی پالیسی' })).toBeVisible();
});
