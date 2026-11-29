import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

/**
 * Smart search with a stand-in model: loading the real ~160 MB model in every test run would be slow, so
 * /search/runtime/transformers.min.js is answered with a tiny fake that "embeds" every query as the stored vector
 * of the first judgment in the real committed index. Everything else (worker, index files, ranking, UI) is real.
 */
const FAKE_RUNTIME = `
export const env = { backends: { onnx: { wasm: {} } } };
let target = null;
export async function pipeline() {
  // exercise the download progress path through the worker's same-site fetch
  const r = await env.fetch(self.location.origin + '/search/model/fake-weights.bin');
  await r.arrayBuffer();
  await new Promise((ok) => setTimeout(ok, 400));
  const [ids, bin] = await Promise.all([
    fetch('/search/caselaw.ids.json').then((x) => x.json()),
    fetch('/search/caselaw.bin').then((x) => x.arrayBuffer()),
  ]);
  const view = new DataView(bin);
  const count = view.getUint32(4, true), dims = view.getUint32(8, true);
  const scale = view.getFloat32(12, true);
  const q = new Int8Array(bin, 12 + count * 4, dims);
  target = Float32Array.from(q, (x) => x * scale);
  return async () => ({ data: target });
}
`;

async function fakeModel(page: Page) {
  const meta = await (await page.request.get('/search/meta.json')).json();
  await page.route('**/search/runtime/transformers.min.js', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_RUNTIME }));
  await page.route('**/search/model/manifest.json', (r) =>
    r.fulfill({ json: { model: meta.model, revision: meta.revision, partBytes: 1, files: [{ path: 'fake-weights.bin', size: 4096, parts: 0 }], runtime: [] } }),
  );
  await page.route('**/search/model/fake-weights.bin', (r) => r.fulfill({ contentType: 'application/octet-stream', body: Buffer.alloc(4096) }));
  const ids = (await (await page.request.get('/search/caselaw.ids.json')).json()).ids as string[];
  return ids[0];
}

function trackOutside(page: Page) {
  const outside: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) outside.push(r.url());
  });
  return outside;
}

const toggle = (page: Page) => page.getByRole('button', { name: 'Smart search' });
const cards = (page: Page) => page.locator('section.card-fx');

test('Case Law: the Smart search switch ranks by meaning, also for Urdu, without talking to any other website', async ({ page }) => {
  const outside = trackOutside(page);
  const firstId = await fakeModel(page);
  const first = (await (await page.request.get(`/caselaw/${firstId.split('-')[0] === 'pcl' ? 'pakistancaselaw' : firstId.split('-')[0]}/index.json`)).json()).find(
    (j: { id: string }) => j.id === firstId,
  );
  await page.goto('/app/case-law/');
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByText(/First use downloads about \d+ MB once/)).toBeVisible();

  // an Urdu query has no keyword matches in the English judgments
  await page.getByLabel('Search judgments').fill('ضمانت کی درخواست');
  await expect(page.getByText('No judgments match')).toBeVisible();

  // keyboard: focus the switch and press Space
  await toggle(page).focus();
  await page.keyboard.press('Space');
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status').filter({ hasText: /Preparing smart search/ })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Results are ranked by meaning' })).toBeVisible({ timeout: 15_000 });

  await expect(cards(page).first()).toContainText(first.title);
  await expect(cards(page).first().getByText('Matched by meaning')).toBeVisible();
  await expect(page.getByText(/^\d+ judgments$/)).toBeVisible();

  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);

  // the choice is remembered, and switching it off goes back to keyword search
  await page.reload();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  await toggle(page).click();
  await page.getByLabel('Search judgments').fill('ضمانت کی درخواست');
  await expect(page.getByText('No judgments match')).toBeVisible();
  expect(outside).toEqual([]);
});

test('Laws: Smart search over the official index marks results matched by meaning', async ({ page }) => {
  const outside = trackOutside(page);
  await fakeModel(page);
  await page.goto('/app/laws/');
  await page.getByLabel('Search laws').fill('کرایہ داری کا قانون');
  await toggle(page).click();
  const list = page.getByRole('list', { name: 'Laws on the official codes' });
  await expect(list.getByText('Matched by meaning').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/^\d+ laws$/)).toBeVisible();
  expect(outside).toEqual([]);
});

test('if the model cannot load, Smart search says so and keyword results stay', async ({ page }) => {
  await page.route('**/search/runtime/transformers.min.js', (r) => r.fulfill({ status: 404, body: 'gone' }));
  await page.goto('/app/case-law/');
  await page.getByLabel('Search judgments').fill('bail');
  await toggle(page).click();
  await expect(page.getByRole('status').filter({ hasText: 'Smart search couldn’t be loaded, so keyword search is shown.' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(cards(page).first()).toBeVisible();
  await expect(page.getByText('Matched by meaning')).toHaveCount(0);
});

test('on a device without WebAssembly, Smart search quietly stays on keyword search', async ({ page }) => {
  await page.addInitScript(() => {
    // @ts-expect-error simulate an old or locked-down browser
    delete window.WebAssembly;
  });
  await page.goto('/app/case-law/');
  await page.getByLabel('Search judgments').fill('bail');
  await toggle(page).click();
  await expect(page.getByRole('status').filter({ hasText: 'can’t run on this device' })).toBeVisible();
  await expect(cards(page).first()).toBeVisible();
  await expect(page.getByText('Matched by meaning')).toHaveCount(0);
});

test('with the model already on this device, a search with almost no keyword matches adds results similar by meaning', async ({ page }) => {
  await fakeModel(page);
  await page.goto('/app/');
  // pretend the one-time download happened earlier
  await page.evaluate(async () => {
    const c = await caches.open('wakeel-smart-search');
    await c.put('/search/model/Xenova/multilingual-e5-small/onnx/model_quantized.onnx', new Response('x'));
  });
  await page.goto('/app/case-law/');
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  await page.getByLabel('Search judgments').fill('مالک مکان گھر خالی کروانا چاہتا ہے');
  await expect(page.getByRole('heading', { name: 'Similar by meaning' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('region', { name: 'Similar by meaning' }).getByText('Matched by meaning').first()).toBeVisible();
});
