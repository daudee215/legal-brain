/** What every page does as it loads: the notice when a script is missing, the fonts fetched first, and the list versions. */
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import nextConfig from '../../next.config';
import { LOAD_GUARD } from '../../src/lib/csp';

const fail = (src: string) => {
  const s = document.createElement('script');
  s.type = 'text/plain'; // jsdom must not try to load it
  s.src = src;
  document.body.append(s);
  s.dispatchEvent(new Event('error'));
};

describe('a page whose script did not arrive', () => {
  afterEach(() => document.body.replaceChildren());

  it('says so in English and Urdu with a button to load it again', () => {
    new Function(LOAD_GUARD)();
    fail('/icons/x.js');
    expect(document.getElementById('load-failed')).toBeNull();
    fail('/_next/static/chunks/a.js');
    fail('/_next/static/chunks/b.js');
    const bar = document.querySelectorAll('#load-failed');
    expect(bar).toHaveLength(1);
    expect(bar[0].textContent).toContain('This page did not load fully');
    expect(bar[0].textContent).toContain('یہ صفحہ پورا نہیں کھلا');
    expect(bar[0].querySelector('button')?.textContent).toContain('Try again');
  });

  it('leaves a part that fails later to the app’s own message', () => {
    new Function(LOAD_GUARD)();
    window.dispatchEvent(new Event('load'));
    document.body.replaceChildren();
    fail('/_next/static/chunks/pdf.js');
    expect(document.getElementById('load-failed')).toBeNull();
  });
});

describe('fonts', () => {
  it('only the font on every screen is fetched ahead of the scripts, and no italic that nothing shows', () => {
    const src = readFileSync('src/app/layout.tsx', 'utf8');
    expect(src).not.toContain('-italic.woff2');
    const ahead = src.split('localFont({').slice(1).map((s) => s.split('});')[0]).filter((s) => !s.includes('preload: false'));
    const bytes = ahead.flatMap((s) => [...s.matchAll(/'\.\/(fonts\/[^']+)'/g)]).reduce((n, m) => n + statSync(`src/app/${m[1]}`).size, 0);
    expect(bytes).toBeGreaterThan(0);
    expect(bytes).toBeLessThan(400_000);
  });
});

describe('the big lists', () => {
  it('each has a version that comes from its content alone', () => {
    const versions = JSON.parse(nextConfig.env!.NEXT_PUBLIC_LIST_VERSIONS!) as Record<string, string>;
    for (const a of ['/caselaw/lhc/index.json', '/caselaw/pakistancaselaw/index.json', '/caselaw/precedents.json', '/statutes/federal.json']) {
      expect(versions[a], a).toBe(createHash('sha256').update(readFileSync(`public${a}`)).digest('hex').slice(0, 10));
    }
    expect(versions['/statutes/meta.json']).toBeUndefined(); // it says when the lists were checked, so it changes
  });
});
