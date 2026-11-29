/**
 * The AI assistant page. The static test build cannot reach Supabase or Anthropic, so a signed-in person is the app's
 * Playwright-only pretend chamber (src/lib/cloud/e2eCloud.ts), and the Edge Function is answered here with page.route
 * on this same site (/__e2e/functions/v1/assistant). Nothing leaves the browser.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Page, Route } from '@playwright/test';
import { expect, test } from './fixtures';

const FN = '**/__e2e/functions/v1/assistant';
const credits = { balance: 29, bonus: 0, allowance: 30, resetsAt: '2026-12-31T19:00:00.000Z' };

async function signInFake(page: Page) {
  const cfg = { userId: 'm1', email: 'm1@example.pk', chamber: { id: 'ch1', name: 'Test Chamber', plan: 'solo' }, members: [{ user_id: 'm1', role: 'senior', name: 'Test Senior', email: 'm1@example.pk' }] };
  await page.addInitScript((c) => {
    (window as unknown as { __lbE2ECloud: unknown }).__lbE2ECloud = c;
  }, cfg);
}

/** Requests to anywhere but this site and our Supabase project (never Anthropic: the function calls it, not the browser). */
function watchOutside(page: Page) {
  const outside: string[] = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    const ours = ['localhost', '127.0.0.1'].includes(u.hostname) || u.hostname.endsWith('.supabase.co');
    if (!ours && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) outside.push(r.url());
  });
  return outside;
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return r.violations.map((v) => `${v.id}: ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

test('signed out: asks the person to sign in, and calls nothing', async ({ page }) => {
  const outside = watchOutside(page);
  let called = false;
  await page.route(FN, (r) => {
    called = true;
    return r.abort();
  });
  await page.goto('/app/assistant/', { waitUntil: 'networkidle' });
  await expect(page.getByText('Sign in to use the AI assistant')).toBeVisible();
  expect(called).toBe(false);
  expect(outside).toEqual([]);
});

test('not set up yet: a calm "AI is being set up" state, no error', async ({ page }) => {
  await signInFake(page);
  await page.route(FN, (r: Route) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 'NOT_FOUND', message: 'Requested function was not found' }) }));
  await page.goto('/app/assistant/');
  await expect(page.getByText('AI is being set up')).toBeVisible();
  await expect(page.locator('main [role="alert"]')).toHaveCount(0);
  expect(await axe(page)).toEqual([]);
});

test('a mocked answer shows clickable citations to the library, and the credits left', async ({ page }) => {
  const outside = watchOutside(page);
  await signInFake(page);
  let asked: { question?: string; passages?: { tag: string; id: string; href: string; kind: string }[] } = {};
  await page.route(FN, async (r: Route) => {
    const body = JSON.parse(r.request().postData() ?? '{}');
    if (body.action === 'status') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ credits: { ...credits, balance: 30 } }) });
    asked = body;
    const p1 = body.passages[0];
    const answer = `Bail may be granted where the case calls for further inquiry [${p1.tag}].\n- The court weighs the material on record [${p1.tag}]\nThis is not legal advice. Verify against the official text before relying on it.`;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ answer, lang: 'en', cached: false, truncated: false, refused: false, credits }) });
  });
  await page.goto('/app/assistant/');
  await expect(page.getByText('30 credits left this month')).toBeVisible();
  await page.getByLabel('Your question').fill('When is bail granted on the ground of further inquiry under section 497?');
  await page.getByRole('button', { name: 'Ask' }).click();
  await expect(page.getByText('29 credits left this month')).toBeVisible({ timeout: 20_000 });

  // The question went with real passages from our own library.
  expect(asked.question).toContain('further inquiry');
  expect(asked.passages?.length).toBeGreaterThan(0);
  expect(asked.passages?.length).toBeLessThanOrEqual(5);
  expect(asked.passages?.every((p) => p.href.startsWith('/app/'))).toBe(true);

  // Two citation chips in the answer and one entry in the sources list all open that passage.
  const first = asked.passages![0];
  const sel = first.kind === 'judgment' ? `a[href*="id=${encodeURIComponent(first.id)}"]` : 'a[href*="/app/laws/"]';
  await expect(page.locator(sel).first()).toBeVisible();
  expect(await page.locator(sel).count()).toBeGreaterThanOrEqual(3);  await expect(page.getByText('Sources from the library')).toBeVisible();
  await expect(page.getByText(/This is not legal advice/)).toBeVisible();
  expect(await axe(page)).toEqual([]);

  // Kept on this device only.
  const saved = await page.evaluate(() => window.localStorage.getItem('lb.assistant.chats.m1') ?? '');
  expect(saved).toContain('further inquiry');
  expect(outside).toEqual([]);
});

test('out of credits: says when they reset and offers to request more', async ({ page }) => {
  await signInFake(page);
  await page.route(FN, (r: Route) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ credits: { ...credits, balance: 0 } }) }));
  await page.goto('/app/assistant/');
  await expect(page.getByText('You have used this month’s AI credits')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Request more credits' })).toHaveAttribute('href', /^mailto:support@wakeelpropk\.com/);
  await expect(page.getByRole('button', { name: 'Ask' })).toBeDisabled();
  expect(await axe(page)).toEqual([]);
});
