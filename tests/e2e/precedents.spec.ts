import { expect, test } from './fixtures';

const CITE = '2015 SCMR 456';

test('Most cited tab lists precedents from the library, and search narrows it', async ({ page }) => {
  await page.goto('/app/precedents/');
  await page.getByRole('tab', { name: 'Most cited in Pakistani judgments' }).click();
  await expect(page).toHaveURL(/tab=cited/);
  await expect(page.getByText(/Built automatically from the citations inside [\d,]+ judgments in our library/)).toBeVisible();
  await expect(page.getByText(/^[\d,]+ citations$/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Citing judgments/ })).toHaveCount(25);
  await page.getByRole('button', { name: /Show more/ }).click();
  await expect(page.getByRole('button', { name: /^Citing judgments/ })).toHaveCount(50);

  await page.getByLabel('Search most cited precedents').fill('2015 s.c.m.r. 456');
  await expect(page.getByText('1 citation', { exact: true })).toBeVisible();
  await expect(page.getByText(CITE, { exact: true })).toBeVisible();
  await expect(page.getByText(/Cited by \d+ judgments/)).toBeVisible();
});

test('citing judgments open in the reader, and the reader links citations back', async ({ page }) => {
  await page.goto(`/app/precedents/?tab=cited&q=${encodeURIComponent(CITE)}`);
  await expect(page.getByLabel('Search most cited precedents')).toHaveValue(CITE);
  await page.getByRole('button', { name: /^Citing judgments/ }).click();
  const first = page.locator('a[href^="/app/case-law/read/"]').first();
  await expect(first).toBeVisible();
  await first.click();
  await expect(page).toHaveURL(/\/app\/case-law\/read\/\?id=/);
  const back = page.locator(`a[title="Find ${CITE} in the most cited precedents"]`).first();
  await expect(back).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(/\/app\/precedents\/\?tab=cited&q=/);
  await expect(page.getByLabel('Search most cited precedents')).toHaveValue(CITE);
});

test('Save to my citation bank adds an entry to the bank', async ({ page }) => {
  await page.goto(`/app/precedents/?tab=cited&q=${encodeURIComponent(CITE)}`);
  await page.getByRole('button', { name: `Save ${CITE} to my citation bank` }).click();
  await expect(page.getByText(`${CITE} saved to your citation bank`)).toBeVisible();
  await expect(page.getByText('In my citation bank')).toBeVisible();
  await page.getByRole('tab', { name: 'My citation bank' }).click();
  await expect(page.getByRole('button', { name: `Copy citation ${CITE}` })).toBeVisible();
  // it stays saved after a reload, as an ordinary editable entry
  await page.reload();
  await expect(page.getByRole('button', { name: `Copy citation ${CITE}` })).toBeVisible();
});
