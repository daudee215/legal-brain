import { expect, test } from './fixtures';

test('Case Law lists judgments from every court and a search narrows them', async ({ page }) => {
  await page.goto('/app/case-law/');
  await expect(page.getByRole('tab', { name: /All courts \([\d,]+\)/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: /Supreme Court \([\d,]+\)/ })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Sindh High Court \([\d,]+\)/ })).toBeVisible();
  await expect(page.getByText(/^[\d,]+ judgments$/)).toBeVisible();
  await page.getByLabel('Search judgments').fill('Muhammad Shoaib 1290');
  // the search also reads inside every judgment, so others that mention these words follow; the match comes first
  await expect(page.getByText(/^\d+ judgments? /).or(page.getByText(/^\d+ judgments?$/)).first()).toBeVisible();
  const first = page.getByRole('main').getByRole('link', { name: /^Muhammad Shoaib v\. The State/ }).first();
  await expect(first).toHaveText(/Muhammad Shoaib v\. The State & another/);
  await first.click();
  await expect(page).toHaveURL(/\/app\/case-law\/read\/\?id=sc-crl-p-l-a-1290-2021/);
  await expect(page.getByRole('heading', { name: 'Muhammad Shoaib v. The State & another' })).toBeVisible();
  await expect(page.getByText('Decided 6 Dec 2021')).toBeVisible();
  await expect(page.getByText('Justice Munib Akhtar', { exact: true })).toBeVisible();
});

test('find-in-judgment highlights matches; subject filter and Show more work', async ({ page }) => {
  await page.goto('/app/case-law/read/?id=sc-crl-p-l-a-1290-2021');
  await page.getByPlaceholder(/Find in this judgment/).fill('bail');
  await expect(page.getByText(/\d+ match(es)? highlighted/)).toBeVisible();
  expect(await page.locator('mark').count()).toBeGreaterThan(0);

  await page.goto('/app/case-law/?subject=Bail');
  await expect(page.getByLabel('Subject')).toHaveValue('Bail');
  const cards = page.locator('a[href^="/app/case-law/read/"]');
  await expect(cards).toHaveCount(25);
  await page.getByRole('button', { name: /Show more/ }).click();
  await expect(cards).toHaveCount(50);
});

test('a statute page links to the Supreme Court judgments that cite it', async ({ page }) => {
  await page.goto('/app/laws/crpc-1898/');
  await expect(page.getByRole('heading', { name: 'Judgments citing this law', exact: true })).toBeVisible();
  await page.getByRole('link', { name: /See all/ }).click();
  await expect(page).toHaveURL(/law=crpc-1898/);
  await expect(page.getByText('Code of Criminal Procedure').first()).toBeVisible();
});

test('a Sindh High Court judgment shows its citation, bench seat, result and the court’s own text', async ({ page }) => {
  await page.goto('/app/case-law/?source=shc');
  await expect(page.getByRole('tab', { name: /Sindh High Court/ })).toHaveAttribute('aria-selected', 'true');
  const first = page.locator('a[href^="/app/case-law/read/?id=shc-"]').first();
  const title = (await first.innerText()).trim();
  await first.click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText('Sindh High Court', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/bench$/).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /Original on the Sindh High Court website/ })).toHaveAttribute('href', /caselaw\.shc\.gov\.pk\/caselaw\/view-file\//);
  expect(await page.locator('.font-reading p, details div div').count()).toBeGreaterThan(0);
});

test('Case Law shows only real judgments — there is no examples tab', async ({ page }) => {
  await page.goto('/app/case-law/');
  await expect(page.getByRole('tab', { name: /All courts \([\d,]+\)/ })).toBeVisible();
  await expect(page.getByRole('tab', { name: /demo|example/i })).toHaveCount(0);
  await expect(page.getByText(/illustrative/i)).toHaveCount(0);
});

for (const fixture of [
  { court: 'Lahore High Court', search: '2026 LHC 9206', id: 'lhc-20269206', source: /^https:\/\/sys\.lhc\.gov\.pk\/appjudgments\/2026LHC9206\.pdf$/ },
  { court: 'Islamabad High Court', search: 'Chaudhary Bashir Ahmed 3352-2026', id: 'ihc-288469', source: /^https:\/\/mis\.ihc\.gov\.pk\/frmRdJgmnt\?/ },
  { court: 'Peshawar High Court', search: '2026 PHC 7585', id: 'phc-5164110715759692572', source: /^https:\/\/www\.peshawarhighcourt\.gov\.pk\/PHCCMS\/judgments\// },
]) {
  test(`a ${fixture.court} judgment can be found and opened from its court tab`, async ({ page }) => {
    await page.goto('/app/case-law/');
    const tab = page.getByRole('tab', { name: new RegExp(`^${fixture.court} \\([1-9][\\d,]*\\)$`) });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await page.getByLabel('Search judgments').fill(fixture.search);
    const link = page.locator(`a[href="/app/case-law/read/?id=${fixture.id}"]`);
    await expect(link).toBeVisible();
    const title = (await link.innerText()).trim();
    await link.click();
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: `Original on the ${fixture.court} website` })).toHaveAttribute('href', fixture.source);
    await expect(page.locator('.font-reading p').first()).toBeVisible();
  });
}

test('a judgment from Pakistan Case Law retains its citation, court and source', async ({ page }) => {
  await page.goto('/app/case-law/?source=lhc');
  await page.getByLabel('Search judgments').fill('2025 PCrLJ 233');
  const link = page.getByRole('link', { name: 'Nasira Ashfaq v. Director General Safe Cities Authority, Punjab' });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/id=pcl-235254(&|$)/); // &find=… when the words were found inside the text
  await expect(page.getByRole('heading', { name: 'Nasira Ashfaq v. Director General Safe Cities Authority, Punjab' })).toBeVisible();
  await expect(page.getByText('Lahore High Court', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Read on Pakistan Case Law' })).toHaveAttribute('href', /pakistancaselaw\.com\/case\/235254\//);
  await expect(page.getByText('Personal contact, identity card and passport numbers have been redacted.')).toBeVisible();
  await expect(page.getByText('[contact number redacted]', { exact: false }).first()).toBeVisible();
});

test('a judgment can be bookmarked and found under Bookmarked', async ({ page }) => {
  await page.goto('/app/case-law/read/?id=sc-crl-p-l-a-1290-2021');
  await page.getByRole('button', { name: /^Bookmark: Muhammad Shoaib/ }).click();
  await expect(page.getByRole('button', { name: /^Remove bookmark: Muhammad Shoaib/ })).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/app/case-law/');
  await page.getByRole('tab', { name: 'Bookmarked (1)' }).click();
  await expect(page.getByText('1 judgment', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Muhammad Shoaib v. The State & another' })).toBeVisible();
  // Unbookmark from the list: it leaves the Bookmarked tab.
  await page.getByRole('button', { name: /^Remove bookmark: Muhammad Shoaib/ }).click();
  await expect(page.getByText('No bookmarks yet')).toBeVisible();
});

test('judgments can be narrowed by their result', async ({ page }) => {
  await page.goto('/app/case-law/');
  const result = page.getByLabel('Result', { exact: true });
  await expect(result.locator('option', { hasText: /^Bail granted \([\d,]+\)$/ })).toHaveCount(1);
  await result.selectOption('Bail granted');
  await expect(page.getByText('Result: Bail granted').first()).toBeVisible();
  await expect(page.getByText(/^Result: (?!Bail granted)/)).toHaveCount(0);
  await expect(page.locator('a[href^="/app/case-law/read/"]')).toHaveCount(25);
});

test('a judgment lists the sections it cites; each opens the law, and a section lists the judgments citing it', async ({ page }) => {
  await page.goto('/app/case-law/read/?id=lhc-20268370');
  const cited = page.getByRole('list', { name: 'Sections cited' });
  await expect(cited.getByRole('link', { name: 'CrPC S. 497' })).toHaveAttribute('href', '/app/laws/crpc-1898/#s-497');
  await cited.getByRole('listitem').filter({ hasText: 'CrPC S. 497' }).getByRole('link', { name: 'others' }).click();
  await expect(page).toHaveURL(/section=crpc-1898%3A497/);
  await expect(page.getByText('Citing').locator('..').getByText('CrPC S. 497')).toBeVisible();
  await expect(page.locator('a[href^="/app/case-law/read/"]')).toHaveCount(25);

  await page.goto('/app/laws/crpc-1898/#s-497');
  const link = page.getByRole('link', { name: /judgments cite this section/ });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/app\/case-law\/\?section=crpc-1898%3A497/);
});

test('a Peshawar judgment the court published as a scan reads in full, marked as read by OCR', async ({ page }) => {
  await page.goto('/app/case-law/read/?id=phc-13498620948552179476');
  await expect(page.getByText('Read from a scan')).toBeVisible();
  await expect(page.getByTestId('ocr-note')).toContainText('read by machine (OCR)');
  await expect(page.getByText(/called in question the/).first()).toBeVisible();
});

test('a judgment named only by its case number links to our copy, and that copy lists who cites it', async ({ page }) => {
  await page.goto('/app/case-law/read/?id=ihc-42368');
  const cited = page.getByRole('link', { name: 'Writ Petition No. 8 of 2020' });
  await expect(cited).toBeVisible();
  await cited.click();
  await expect(page).toHaveURL(/id=ihc-14533/);
  await expect(page.getByText(/judgments? in this library cites? this judgment/)).toBeVisible();
});

test('opening a cited judgment changes the page, and Back returns to the first one', async ({ page }) => {
  await page.goto('/app/case-law/read/?id=ihc-42368');
  const first = page.getByRole('heading', { level: 1, name: 'Abdul majid Yousfani v. Establishment Division etc' });
  await expect(first).toBeVisible();
  await page.getByRole('link', { name: 'Writ Petition No. 8 of 2020' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sikandar Hayat Maken v. FOP etc' })).toBeVisible();
  await page.goBack();
  await expect(first).toBeVisible();
});

test('a printed judgment has its name and its text on the paper', async ({ page }) => {
  await page.goto('/app/case-law/read/?id=sc-crl-p-l-a-1290-2021');
  const name = page.getByRole('heading', { level: 1, name: 'Muhammad Shoaib v. The State & another' });
  await expect(name).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(name).toBeVisible();
  await expect(page.locator('.font-reading p').first()).toBeVisible();
  await expect(page.getByPlaceholder(/Find in this judgment/)).toBeHidden();
});

test('a judgment loads the list of its own court, and of the courts its links need, no others', async ({ page }) => {
  const lists = new Set<string>();
  page.on('request', (r) => {
    const m = /\/caselaw\/([a-z]+)\/index\.json/.exec(r.url());
    if (m) lists.add(m[1]);
  });
  await page.goto('/app/case-law/read/?id=sc-crl-p-l-a-1290-2021', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: /^Cases this judgment cites/ })).toBeVisible();
  expect([...lists]).toEqual(['sc']);

  // Cited in a Lahore judgment, whose name comes from the Lahore list.
  lists.clear();
  await page.goto('/app/case-law/read/?id=pcl-235254', { waitUntil: 'networkidle' });
  const citing = page.locator('a[href="/app/case-law/read/?id=lhc-2025825"]');
  await expect(citing).toBeVisible();
  await expect(citing).not.toContainText('lhc-2025825');
  expect([...lists].sort()).toEqual(['lhc', 'pakistancaselaw']);
});

test('changing court keeps the chosen subject, and its box still shows it', async ({ page }) => {
  await page.goto('/app/case-law/?subject=Customs%20Act');
  const subject = page.getByLabel('Subject');
  await expect(subject).toHaveValue('Customs Act');
  // This court has no judgment on the subject, so it is not among the court's own choices.
  await page.getByRole('tab', { name: /^GB Appellate Court/ }).click();
  await expect(page.getByText('No judgments match')).toBeVisible();
  await expect(subject).toHaveValue('Customs Act');
});
