import { expect, test } from './fixtures';

const list = (page: import('@playwright/test').Page) => page.getByRole('list', { name: 'Laws on the official codes' });

test('Laws page lists laws from the official codes, searchable and filtered by province', async ({ page }) => {
  await page.goto('/app/laws/');
  await expect(page.getByRole('heading', { name: /All laws on the official codes \([\d,]+\)/ })).toBeVisible();
  await expect(page.getByText(/^Pakistan Code: [\d,]+ laws, updated /)).toBeVisible();
  await expect(list(page).getByRole('listitem')).toHaveCount(50);

  // search narrows both the summaries and the official list; links go to the official site
  await page.getByLabel('Search laws').fill('limitation act 1908');
  // the federal Act and the Punjab Code's copy of it, each linking to its own official site
  const limitation = list(page).getByRole('listitem').filter({ hasText: /^Limitation Act, 1908/ });
  await expect(limitation).toHaveCount(2);
  await expect(limitation.getByRole('link', { name: /^Open Limitation Act, 1908 on pakistancode\.gov\.pk/ })).toHaveAttribute('href', /^https:\/\/pakistancode\.gov\.pk\/english\//);
  await expect(limitation.getByRole('link', { name: /^Open Limitation Act, 1908 on punjabcode\.punjab\.gov\.pk/ })).toHaveAttribute('href', /^https:\/\/punjabcode\.punjab\.gov\.pk\//);

  // a province shows only that province's code
  await page.getByLabel('Search laws').fill('rent');
  await page.getByRole('button', { name: 'Sindh', exact: true }).click();
  await expect(list(page).getByRole('listitem').first()).toBeVisible();
  for (const href of await list(page).getByRole('link', { name: /^Open .* on / }).evaluateAll((as) => as.map((a) => a.getAttribute('href')))) {
    expect(href).toMatch(/^https:\/\/sindhlaws\.gov\.pk\//);
  }
  await expect(list(page).getByRole('link', { name: /^Official PDF of / }).first()).toHaveAttribute('href', /^https:\/\/sindhlaws\.gov\.pk\/.*\.pdf$/);

  // type filter
  await page.getByLabel('Type of law').selectOption('Ordinance');
  await expect(list(page).getByRole('listitem').first()).toContainText('Ordinance');
  await expect(list(page).getByText('Act', { exact: true })).toHaveCount(0);
});

test('a code that could not be reached says so and links to the official site', async ({ page }) => {
  // Every list is there today, so the page is given one that has never been read.
  await page.route('**/statutes/meta.json*', async (route) => {
    const response = await route.fetch();
    const meta = (await response.json()) as { sources: { id: string; status: string; count: number }[] };
    Object.assign(meta.sources.find((s) => s.id === 'punjab')!, { status: 'unreachable', count: 0 });
    await route.fulfill({ response, json: meta });
  });
  await page.goto('/app/laws/');
  await page.getByRole('button', { name: 'Punjab', exact: true }).click();
  const sources = page.getByRole('list', { name: 'Official sources' });
  await expect(sources).toBeVisible();
  const punjab = sources.getByRole('listitem').filter({ hasText: 'Punjab Code' });
  await expect(punjab).toHaveCount(1);
  await expect(punjab).toContainText('could not be reached');
  await expect(punjab.getByRole('link', { name: 'punjabcode.punjab.gov.pk' })).toHaveAttribute('href', 'https://punjabcode.punjab.gov.pk/');
});

test('the official list reads in Urdu', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('lb.lang', 'ur'));
  await page.goto('/app/laws/');
  await expect(page.getByRole('heading', { name: /سرکاری کوڈز پر موجود تمام قوانین/ })).toBeVisible();
  await expect(page.getByRole('link', { name: / کو pakistancode\.gov\.pk پر کھولیں$/ }).first()).toBeVisible();
  await expect(page.getByText('سرکاری صفحہ').first()).toBeVisible();
});

test('a section search loads a tax law only when it names one, then opens the section', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => r.url().includes('/statutes/full/') && asked.push(r.url()));
  await page.goto('/app/laws/');
  await page.getByLabel('Search laws').fill('bail 497');
  const hits = page.getByRole('region', { name: 'Matching sections' });
  await expect(hits.getByRole('link').first()).toBeVisible();
  expect(asked.some((u) => u.includes('income-tax-2001'))).toBe(false);

  await page.getByLabel('Search laws').fill('income tax 114');
  const hit = hits.getByRole('link', { name: /Return of income/ }).first();
  await expect(hit).toHaveAttribute('href', '/app/laws/income-tax-2001/#s-114');
  await hit.click();
  await expect(page.locator('#s-114')).toBeVisible();
  await expect(page.locator('#s-114')).toContainText('Return of income');
});
