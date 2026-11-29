import { expect, test } from './fixtures';
import { ROUTES } from './routes';

/** A brand-new device: nothing saved, no sample practice. Everything shown must be real or the person's own. */
test.use({ samplePractice: false });

const INVENTED = ['Ayesha Khan', 'Muhammad Usman', 'Khan & Associates', 'Zahid Traders', 'illustrative', 'Illustrative', 'Demo News', 'example.pk'];

test('a fresh device opens an empty dashboard of your own, with nothing invented', async ({ page }) => {
  await page.goto('/app/');
  await expect(page.getByText('No cases yet')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Add a case' })).toBeVisible();
  const text = await page.locator('body').innerText();
  for (const word of INVENTED) expect(text, word).not.toContain(word);
  await expect(page.getByText(/demo/i)).toHaveCount(0);
  // Reading the dashboard saves nothing on the device.
  expect(await page.evaluate(() => window.localStorage.getItem('lb.db.v1'))).toBeNull();
});

test('the not-signed-in banner says where the practice lives and offers an account', async ({ page }) => {
  await page.goto('/app/');
  const banner = page.getByText('Not signed in — this practice is saved only in this browser.', { exact: false });
  await expect(banner).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign up', exact: true })).toHaveAttribute('href', '/signup/');
  await expect(page.getByRole('link', { name: 'Log in', exact: true })).toHaveAttribute('href', '/login/');
  await page.getByRole('button', { name: 'Hide this notice' }).click();
  await expect(banner).toHaveCount(0);
});

test('browsing a fresh device saves nothing until you add something', async ({ page }) => {
  await page.goto('/app/cases/');
  await expect(page.getByText(/No (matching )?cases/).first()).toBeVisible();
  await page.goto('/app/diary/');
  await expect(page.locator('h1').first()).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem('lb.db.v1'))).toBeNull();
});

test('Legal News and the AI Assistant are not in the menu, and say they are coming soon', async ({ page }) => {
  await page.goto('/app/');
  const nav = page.getByRole('navigation').first();
  await expect(nav.getByRole('link', { name: 'Case Law' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Legal News/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /AI Assistant/ })).toHaveCount(0);
  await page.goto('/app/news/');
  await expect(page.getByText('Legal news is coming soon.')).toBeVisible();
  await page.goto('/app/news/?tab=notifications');
  await expect(page.getByText('No notifications')).toBeVisible();
  await page.goto('/app/assistant/');
  await expect(page.getByText('The AI assistant is coming soon')).toBeVisible();
});

test('Case Law has no examples tab', async ({ page }) => {
  await page.goto('/app/case-law/');
  await expect(page.getByRole('tab', { name: /All courts \([\d,]+\)/ })).toBeVisible();
  await expect(page.getByRole('tab', { name: /demo|example/i })).toHaveCount(0);
});

test('statute pages say the sections are summaries and link to the official code', async ({ page }) => {
  await page.goto('/app/laws/');
  await expect(page.getByText(/Section texts here are short summaries to help you find the right provision/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'the Pakistan Code' })).toHaveAttribute('href', 'https://pakistancode.gov.pk');
  await page.goto('/app/laws/crpc-1898/');
  await expect(page.getByText(/read the official text before relying on it/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'the Pakistan Code' })).toHaveAttribute('href', 'https://pakistancode.gov.pk');
  await page.goto('/app/laws/punjab-rent-2009/');
  await expect(page.getByRole('link', { name: 'the Punjab Code' })).toHaveAttribute('href', 'https://punjabcode.punjab.gov.pk');
});

test('the landing page offers sign-up, not a demo', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: /Start free/ }).first()).toHaveAttribute('href', '/signup/');
  await expect(page.getByRole('link', { name: /demo/i })).toHaveCount(0);
  const text = await page.locator('body').innerText();
  for (const word of INVENTED) expect(text, word).not.toContain(word);
});

for (const path of ROUTES.filter((p) => p.startsWith('/app/'))) {
  test(`no invented content on a fresh device: ${path}`, async ({ page }) => {
    await page.goto(path);
    // (a case id from elsewhere is simply not found here, so not every page has a heading)
    await expect(page.locator('main').first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    const text = await page.locator('body').innerText();
    for (const word of INVENTED) expect(text, `${path} shows "${word}"`).not.toContain(word);
    expect(text, `${path} mentions a demo`).not.toMatch(/\bdemo\b/i);
  });
}
