import { ASSISTANT } from '../../src/lib/i18n-assistant';
import { expect, test } from './fixtures';
import { ROUTES } from './routes';

// The site is built once and viewed on later days. Pages must not hydrate with build-day dates.
const LATER = new Date(Date.now() + 3 * 86_400_000);

for (const path of ROUTES) {
  test(`no hydration errors 3 days after build: ${path}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.clock.setFixedTime(LATER);
    await page.goto(path, { waitUntil: 'domcontentloaded' }); // external photos must not gate the check
    await expect(page.locator('h1').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('judgment date on the reader matches the list 3 days after build', async ({ page }) => {
  await page.clock.setFixedTime(LATER);
  await page.goto('/app/case-law/?q=Muhammad%20Shoaib%201290');
  // link → its row → the card body, which also holds the date line
  const listText = await page.locator('a[href="/app/case-law/read/?id=sc-crl-p-l-a-1290-2021"]').locator('../..').innerText();
  const listDate = listText.match(/\d{1,2} [A-Z][a-z]{2} \d{4}/)![0];
  await page.goto('/app/case-law/read/?id=sc-crl-p-l-a-1290-2021');
  await expect(page.getByText(`Decided ${listDate}`)).toBeVisible();
});

test('restricted page content is not in the static HTML (no flash for a clerk)', async ({ page, request }) => {
  // The page's own opening line, taken from the app so that rewording it cannot switch this check off.
  const text = ASSISTANT['assistant.subtitle'].en;
  await page.goto('/app/assistant/');
  await expect(page.getByText(text)).toBeVisible(); // a senior does see it
  const html = await (await request.get('/app/assistant/')).text();
  expect(html).toContain('<html'); // the page itself, not an error
  expect(html).not.toContain(text);
});
