import { readFileSync } from 'node:fs';
import { expect, test } from '../e2e/fixtures';

const OUT = 'docs/play-store';
type Step = (page: import('@playwright/test').Page) => Promise<void>;
const shots: [string, string, 'en' | 'ur', Step?][] = [
  ['01-today', '/app/today/', 'en'],
  ['02-case', '/app/case/?id=k1', 'en'],
  ['03-cases', '/app/cases/', 'en'],
  ['04-clients', '/app/clients/', 'en'],
  ['05-today-urdu', '/app/today/', 'ur'],
  ['06-diary', '/app/diary/', 'en'],
  ['07-work-log', '/app/case/?id=k1', 'en', async (page) => {
    await page.getByRole('tab', { name: 'Work log' }).or(page.getByRole('button', { name: 'Work log' })).first().click();
    // Show the entries and the total, not the empty add form.
    await page.getByText('Research on bail in non-prohibitory offences').evaluate((e) => e.scrollIntoView({ block: 'center' }));
  }],
];

for (const [name, path, lang, step] of shots) {
  test(`store screenshot ${name}`, async ({ page }) => {
    await page.addInitScript(
      ({ l, hide }) => {
        window.localStorage.setItem('lb.lang', l);
        window.sessionStorage.setItem(hide, 'off'); // as if the lawyer closed the "Not signed in" note
      },
      { l: lang, hide: 'lb.deviceBanner' },
    );
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('main')).toBeVisible();
    // wait until the loading placeholders are gone and the dev-only Next.js badge is hidden
    await expect(page.locator('main .animate-pulse')).toHaveCount(0, { timeout: 60_000 });
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' });
    if (step) await step(page);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/${name}.png` });
  });
}

test('feature graphic 1024x500', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 1024, height: 500 }, deviceScaleFactor: 1 });
  const icon = readFileSync('public/icons/icon-512.png').toString('base64');
  await page.setContent(`<!doctype html><html><body style="margin:0;width:1024px;height:500px;background:#2e2117;
    display:flex;align-items:center;gap:56px;padding:0 80px;box-sizing:border-box;font-family:Georgia,serif;color:#f4eee4">
    <img src="data:image/png;base64,${icon}" style="width:200px;height:200px;border-radius:44px">
    <div><div style="font-size:72px;font-weight:700;letter-spacing:-1px">Wakeel Pro</div>
    <div style="font-size:30px;margin-top:14px;color:#d9c3a0;font-family:Arial,sans-serif">Cases, hearings &amp; cause lists<br>for Pakistani lawyers</div>
    <div style="font-size:34px;margin-top:22px;direction:rtl;text-align:left;font-family:'Noto Nastaliq Urdu','Jameel Noori Nastaleeq',serif">وکلا کی پریکٹس ڈائری</div></div>
    </body></html>`);
  await page.screenshot({ path: `${OUT}/feature-graphic.png` });
});
