import { expect, test } from './fixtures';
import { ROUTES } from './routes';


for (const path of ROUTES) {
  test(`renders ${path}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const res = await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect(res?.status()).toBe(200);
    await expect(page.locator('h1').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('clerk is blocked from the AI assistant', async ({ page }) => {
  await page.goto('/app/');
  await page.getByLabel('Preview as', { exact: true }).selectOption('clerk');
  await page.goto('/app/assistant/');
  await expect(page.getByText(/doesn.t have access/)).toBeVisible();
});

for (const path of ['/app/chamber/', '/app/settings/', '/app/precedents/']) {
  test(`clerk is blocked from ${path}`, async ({ page }) => {
    await page.goto('/app/');
    await page.getByLabel('Preview as', { exact: true }).selectOption('clerk');
    await page.goto(path);
    await expect(page.getByText(/doesn.t have access/)).toBeVisible();
  });
}

test('the senior can pick a colour scheme and it applies across the app', async ({ page }) => {
  await page.goto('/app/settings/');
  await page.getByRole('button', { name: /Emerald/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'emerald');
  await page.goto('/app/');
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'emerald');
});

test('the AI assistant asks a signed-out visitor to sign in and gives no canned answers', async ({ page }) => {
  await page.goto('/app/assistant/');
  await expect(page.getByText('Sign in to use the AI assistant')).toBeVisible();
  await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0);
});

test('the senior can give one clerk their own rights, and the change can be undone', async ({ page }) => {
  await page.goto('/app/settings/');
  await page.getByRole('tab', { name: 'Access rights' }).click();
  const row = page.getByRole('listitem').filter({ hasText: 'Clerk' }).first();
  await row.getByRole('button', { name: 'Set rights' }).click();
  await row.getByRole('checkbox', { name: /Add and edit cases/ }).check();
  await expect(row.getByText('Own rights')).toBeVisible();
  await row.getByRole('button', { name: /Back to the Clerk rights/ }).click();
  await expect(row.getByText('Follows role')).toBeVisible();
});

test('the reminders tab says morning emails need an account', async ({ page }) => {
  await page.goto('/app/settings/');
  await page.getByRole('tab', { name: 'Reminders' }).click();
  await expect(page.getByRole('checkbox', { name: 'Send morning hearing emails' })).toBeDisabled();
  await expect(page.getByText(/Available once you are signed in/)).toBeVisible();
});

test('the Safety tab explains it needs a shared chamber when not signed in', async ({ page }) => {
  await page.goto('/app/settings/');
  await page.getByRole('tab', { name: 'Safety' }).click();
  await expect(page.getByText(/available once you are signed in to your shared chamber/)).toBeVisible();
});

test('a case offers a hearing prep sheet, calendar entry, camera scan and promised payments', async ({ page }) => {
  await page.goto('/app/cases/');
  await page.getByRole('link', { name: /Zahid Traders/ }).first().click();
  await expect(page.getByRole('button', { name: /Hearing prep sheet/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Add to calendar/ })).toBeVisible();
  await page.getByRole('tab', { name: /Documents/ }).click();
  await expect(page.getByRole('button', { name: /Scan with camera/ })).toBeVisible();
  await page.getByRole('tab', { name: /Fees/ }).click();
  await expect(page.getByText('Promised payments').first()).toBeVisible();
});

test('Today can export hearings to the calendar and Documents can scan with the camera', async ({ page }) => {
  await page.goto('/app/today/');
  await expect(page.getByRole('button', { name: /Export hearings to calendar/ })).toBeVisible();
  await page.goto('/app/documents/');
  await page.getByRole('button', { name: /Scan with camera/ }).click();
  await expect(page.getByRole('button', { name: /Take photo/ }).or(page.getByText(/Take photo/)).first()).toBeVisible();
});

test('the Dashboard has the monthly practice report', async ({ page }) => {
  await page.goto('/app/');
  await expect(page.getByText('Monthly practice report').first()).toBeVisible();
});

test('old Tools, Deadlines and Studio links land on their new pages', async ({ page }) => {
  await page.goto('/app/tools/');
  await expect(page.getByRole('tab', { name: 'Calculators' })).toHaveAttribute('aria-selected', 'true');
  await page.goto('/app/deadlines/');
  await expect(page.getByRole('tab', { name: 'Limitation deadlines' })).toHaveAttribute('aria-selected', 'true');
  await page.goto('/app/studio/');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
});

test('Paper Book lives inside Documents, and old links land on its tab', async ({ page }) => {
  await page.goto('/app/paper-book/');
  await expect(page).toHaveURL(/\/app\/documents\/\?tab=paperbook/);
  await expect(page.getByRole('tab', { name: 'Paper book' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Title page')).toBeVisible();
  await page.getByRole('tab', { name: 'Files' }).click();
  await expect(page).toHaveURL(/\/app\/documents\/$/);
  await expect(page.getByRole('link', { name: 'Paper Book' })).toHaveCount(0);
});

test('the dashboard Fees card can be hidden and shown again, and stays hidden after a reload', async ({ page }) => {
  await page.goto('/app/');
  await expect(page.getByText('Fees outstanding')).toBeVisible();
  await page.getByRole('button', { name: 'Hide fees from the dashboard' }).click();
  await expect(page.getByText(/Fees are hidden on your dashboard/)).toBeVisible();
  await expect(page.getByText('Fees outstanding')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(/Fees are hidden on your dashboard/)).toBeVisible();
  await page.getByRole('button', { name: 'Show fees on the dashboard' }).click();
  await expect(page.getByText('Fees outstanding')).toBeVisible();
});
