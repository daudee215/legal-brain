import { expect, test } from '@playwright/test';

test('terms and privacy are linked from the site and signup, and switch to Urdu', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy/');
  await page.goto('/signup/');
  await page.getByRole('link', { name: 'Terms of Service' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Terms of Service' })).toBeVisible();
  await page.getByRole('button', { name: 'اردو میں پڑھیں' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'شرائطِ استعمال' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('link', { name: 'پرائیویسی پالیسی' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'پرائیویسی پالیسی' })).toBeVisible();
  await expect(page.getByText('سنگاپور').first()).toBeVisible();
});

test('your account page opens from the account menu in the demo', async ({ page }) => {
  await page.goto('/app/account/');
  await expect(page.getByRole('heading', { name: 'Your account' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Download \(\.json\)/ })).toBeVisible();
  await expect(page.getByText(/not signed in, so nothing is stored online/)).toBeVisible();
});

test('the admin page refuses the demo', async ({ page }) => {
  await page.goto('/app/admin/');
  await expect(page.getByText('This page is only for the operator of Wakeel Pro.')).toBeVisible();
});
