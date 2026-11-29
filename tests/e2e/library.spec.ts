import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

test('Law Books shows the shared library beside my shelf, with search, filters and the copyright note', async ({ page }) => {
  await page.goto('/app/library/');
  await expect(page.getByRole('heading', { name: 'Shared library' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'My shelf' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Upload a book \(PDF\)/ })).toBeVisible();

  const report = page.getByRole('link', { name: 'Report a copyright problem' });
  await expect(report).toHaveAttribute('href', /^mailto:support@wakeelpropk\.com\?subject=/);

  const entries = page.getByTestId('shared-entry');
  const total = await entries.count();
  expect(total).toBeGreaterThan(20);

  await page.getByLabel('Search the shared library').fill('qanun shahadat');
  await expect(entries).toHaveCount(1);
  const pdf = page.getByRole('link', { name: /Open PDF: Qanun-e-Shahadat Order, 1984/ });
  await expect(pdf).toHaveAttribute('href', /^https:\/\/pakistancode\.gov\.pk\/pdffiles\/.+\.pdf$/);
  await expect(pdf).toHaveAttribute('target', '_blank');

  await page.getByLabel('Search the shared library').fill('');
  await expect(entries).toHaveCount(total);
  await page.getByRole('button', { name: 'Law Commission reports' }).click();
  await expect(page.getByRole('button', { name: 'Law Commission reports' })).toHaveAttribute('aria-pressed', 'true');
  for (const issuer of await entries.allTextContents()) expect(issuer).toContain('Law and Justice Commission of Pakistan');
  await page.getByRole('button', { name: 'Public-domain books' }).click();
  await expect(entries.first()).toContainText('Public domain');
  await expect(entries.first()).toContainText('Old edition');
});

test('on a phone, "My shelf" and "Shared library" are one tap away, and the page passes the accessibility checks', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/app/library/', { waitUntil: 'networkidle' });
  const jump = page.getByRole('navigation', { name: 'Go to a section' });
  const shelf = page.getByRole('heading', { name: 'My shelf' });
  await expect(shelf).not.toBeInViewport();
  await jump.getByRole('link', { name: 'My shelf' }).click();
  await expect(page).toHaveURL(/#my-shelf$/);
  await expect(shelf).toBeInViewport();
  await jump.getByRole('link', { name: 'Shared library' }).click();
  await expect(page.getByRole('heading', { name: 'Shared library' })).toBeInViewport();
  const a = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(a.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);

  await page.addInitScript(() => window.localStorage.setItem('lb.lang', 'ur'));
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'حصے پر جائیں' }).getByRole('link', { name: 'میری شیلف' })).toBeVisible();
});

test('the shared library reads in Urdu', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('lb.lang', 'ur'));
  await page.goto('/app/library/');
  await expect(page.getByRole('heading', { name: 'مشترکہ لائبریری' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'کاپی رائٹ کے مسئلے کی اطلاع دیں' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'بیئر ایکٹس' })).toBeVisible();
});

test('robots.txt keeps crawlers out of the app and its data, and AI bots out of everything', async ({ page }) => {
  const res = await page.request.get('/robots.txt');
  expect(res.status()).toBe(200);
  const body = await res.text();
  expect(body).toContain('User-agent: GPTBot');
  expect(body).toContain('Disallow: /app/');
  expect(body).toContain('Disallow: /caselaw/');
});

test('app pages ask search engines not to index them; the landing page does not', async ({ page }) => {
  await page.goto('/app/library/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await page.goto('/');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
});
