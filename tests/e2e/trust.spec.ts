import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures';

/** Public pages and the main app pages a visitor or lawyer sees. */
const PAGES = ['/', '/start/', '/signup/', '/login/', '/terms/', '/privacy/', '/cookies/', '/refunds/', '/app/', '/app/cases/', '/app/documents/', '/app/case-law/', '/app/laws/', '/app/tasks/', '/app/library/', '/app/drafting/', '/app/drafting/new/', '/app/assistant/'];

for (const path of PAGES) {
  test(`${path} talks to no other website`, async ({ page }) => {
    const outside: string[] = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (!['localhost', '127.0.0.1'].includes(u.hostname) && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) outside.push(r.url());
    });
    await page.goto(path, { waitUntil: 'networkidle' });
    expect(outside).toEqual([]);
  });

  test(`${path} passes the automated accessibility check (WCAG 2.1 AA)`, async ({ page }) => {
    await page.goto(path, { waitUntil: 'networkidle' });
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    const problems = r.violations.map((v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
    expect(problems).toEqual([]);
  });
}

test('the Urdu font comes from this site', async ({ page }) => {
  const res = await page.request.get('/fonts/noto-nastaliq-urdu-arabic.woff2');
  expect(res.status()).toBe(200);
  expect(Number(res.headers()['content-length'] ?? (await res.body()).length)).toBeGreaterThan(100_000);
});

test('signup can be completed with the keyboard alone, and focus is always visible', async ({ page }) => {
  await page.goto('/signup/');
  const reached = new Set<string>();
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const f = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      const label = el.getAttribute('aria-label') || (el as HTMLInputElement).labels?.[0]?.textContent || el.textContent || '';
      return { label: label.trim().slice(0, 40), visible: s.outlineStyle !== 'none' || s.boxShadow !== 'none' };
    });
    if (f) {
      reached.add(f.label);
      expect(f.visible, `focus ring on "${f.label}"`).toBe(true);
    }
  }
  const all = [...reached].join(' | ');
  for (const want of ['Your full name', 'Email', 'Password', 'I agree to the', 'Create account']) expect(all).toContain(want);
});
