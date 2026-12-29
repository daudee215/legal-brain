import { expect, test } from './fixtures';

/** Everything a user adds can be corrected later: each test edits the sample practice (tests/e2e/fixtures.ts) and checks it after a reload. */

test('edit a case title and judge from the cases list', async ({ page }) => {
  await page.goto('/app/cases/');
  await page.getByRole('button', { name: 'Edit case Muhammad Usman v. The State', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit case' });
  await expect(dialog.getByLabel('Case title')).toBeFocused();
  await dialog.getByLabel('Case title').fill('Muhammad Usman v. The State (Bail)');
  await dialog.getByLabel('Judge / Bench').fill('Single Bench-XII');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('Saved changes');
  await page.reload();
  await page.getByRole('link', { name: 'Muhammad Usman v. The State (Bail)' }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: 'Muhammad Usman v. The State (Bail)' })).toBeVisible();
  await expect(page.getByText('Single Bench-XII')).toBeVisible();
});

test('an empty case title is refused with a message', async ({ page }) => {
  await page.goto('/app/case/?id=k1');
  await page.getByRole('button', { name: 'Edit case Muhammad Usman v. The State', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit case' });
  await dialog.getByLabel('Case title').fill('   ');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Write the case title.');
  page.once('dialog', (d) => d.accept()); // "What you typed here is not saved. Close without saving?"
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test("edit a client's phone", async ({ page }) => {
  await page.goto('/app/clients/');
  await page.getByRole('button', { name: 'Edit client Muhammad Usman' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit client' });
  await dialog.getByLabel('Phone').fill('0300-7654321');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status')).toContainText('Saved Muhammad Usman');
  await page.reload();
  await expect(page.getByText('0300-7654321')).toBeVisible();
  await expect(page.getByText('0300-1234567')).toHaveCount(0);
});

test('edit a task', async ({ page }) => {
  await page.goto('/app/tasks/');
  await page.getByRole('button', { name: 'Edit task: Prepare written arguments' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit task' });
  await dialog.getByLabel('What needs doing').fill('Prepare and file written arguments');
  await dialog.getByLabel('Assign to').selectOption({ label: 'Ayesha Khan' });
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status')).toContainText('Task updated');
  await page.reload();
  await expect(page.getByText('Prepare and file written arguments')).toBeVisible();
  await expect(page.getByText('Prepare written arguments', { exact: true })).toHaveCount(0);
});

test('rename a document and move it to another folder', async ({ page }) => {
  await page.goto('/app/documents/');
  await page.getByRole('button', { name: 'Edit details of Bail petition - Usman.pdf' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit file details' });
  await dialog.getByLabel('File name').fill('Post-arrest bail petition - Usman');
  await dialog.getByLabel('Folder').selectOption('Orders');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status')).toContainText('File details saved');
  await page.reload();
  // The extension is kept, and the file now sits under Orders.
  await page.getByRole('button', { name: /^Orders/ }).click();
  await expect(page.getByRole('table').getByText('Post-arrest bail petition - Usman.pdf')).toBeVisible();
});

test('correct a recorded hearing', async ({ page }) => {
  await page.goto('/app/case/?id=k2');
  await page.getByRole('tab', { name: /Hearings/ }).click();
  await page.getByRole('button', { name: /^Correct hearing of/ }).last().click();
  const dialog = page.getByRole('dialog', { name: 'Correct hearing' });
  await expect(dialog.getByLabel('Proceedings')).toHaveValue('Pre-trial reconciliation failed.');
  await dialog.getByLabel('Proceedings').fill('Pre-trial reconciliation failed; parties referred to mediation.');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status')).toContainText('Hearing corrected');
  await page.reload();
  await page.getByRole('tab', { name: /Hearings/ }).click();
  await expect(page.getByText('Pre-trial reconciliation failed; parties referred to mediation.')).toBeVisible();
});

test('delete a wrongly recorded hearing', async ({ page }) => {
  await page.goto('/app/case/?id=k2');
  await page.getByRole('tab', { name: /Hearings/ }).click();
  await page.getByRole('button', { name: /^Correct hearing of/ }).last().click();
  const dialog = page.getByRole('dialog', { name: 'Correct hearing' });
  await dialog.getByRole('button', { name: 'Delete hearing' }).click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Hearing deleted');
  await expect(page.getByText('Pre-trial reconciliation failed.')).toHaveCount(0);
});

test('edit a recorded payment and the agreed fee', async ({ page }) => {
  await page.goto('/app/case/?id=k1&tab=fees');
  await page.getByRole('button', { name: /^Edit payment of Rs 75,000/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit payment' });
  await dialog.getByLabel('Amount received (Rs)').fill('80000');
  await dialog.getByLabel('Mode').selectOption('Cheque');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status')).toContainText('Payment updated');

  await page.getByRole('button', { name: 'Edit agreed fee' }).click();
  const fee = page.getByRole('dialog', { name: 'Edit agreed fee' });
  await fee.getByLabel('Agreed fee (Rs)').fill('160000');
  await fee.getByRole('button', { name: 'Save changes' }).click();

  await page.reload();
  await expect(page.getByRole('button', { name: /^Edit payment of Rs 80,000/ })).toBeVisible();
  await expect(page.getByText('Rs 160,000').first()).toBeVisible();
});

test('a clerk sees no Edit on cases or clients but can edit tasks', async ({ page }) => {
  await page.goto('/app/');
  await page.evaluate(() => window.localStorage.setItem('lb.role', 'clerk'));
  await page.goto('/app/clients/');
  await expect(page.getByText('Muhammad Usman').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /^Edit client/ })).toHaveCount(0);
  await page.goto('/app/case/?id=k1');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Edit case/ })).toHaveCount(0);
  await page.goto('/app/tasks/');
  await expect(page.getByRole('button', { name: /^Edit task:/ }).first()).toBeVisible();
});

test('a clerk cannot start, change or delete limitation countdowns', async ({ page }) => {
  await page.goto('/app/');
  await page.getByLabel('Preview as', { exact: true }).selectOption('clerk');
  await page.goto('/app/tasks/?tab=deadlines');
  await expect(page.getByRole('tab', { name: 'Limitation deadlines' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: /Start a countdown/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Delete countdown' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Mark filed/ })).toHaveCount(0);
});
