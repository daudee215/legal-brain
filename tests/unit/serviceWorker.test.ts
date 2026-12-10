// @vitest-environment node
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

function loadWorker() {
  const listeners: Record<string, unknown> = {};
  const ctx: Record<string, unknown> = { self: { addEventListener: (t: string, f: unknown) => (listeners[t] = f) }, URL, Set };
  vm.createContext(ctx);
  vm.runInContext(readFileSync('public/sw.js', 'utf8'), ctx);
  return { ctx, listeners };
}

describe('offline worker', () => {
  it('finds the script and style files a page loads, also inside the inline page data', () => {
    const { ctx } = loadWorker();
    const html =
      '<link rel="stylesheet" href="/_next/static/css/a1b2.css" data-precedence="next"/>' +
      '<script src="/_next/static/chunks/webpack-9f.js" async=""></script>' +
      '<script>self.__next_f.push([1,"2:I[\\"/_next/static/chunks/app/app/today/page-77.js\\"]"])</script>' +
      '<script src="/_next/static/chunks/webpack-9f.js"></script><img src="/icon.png">';
    const staticAssetsIn = ctx.staticAssetsIn as (h: string) => string[];
    expect(staticAssetsIn(html)).toEqual(['/_next/static/css/a1b2.css', '/_next/static/chunks/webpack-9f.js', '/_next/static/chunks/app/app/today/page-77.js']);
  });

  it('saves the pages needed at court, Today among them', () => {
    const { ctx, listeners } = loadWorker();
    vm.runInContext('globalThis.__core = CORE', ctx);
    expect(ctx.__core).toEqual(expect.arrayContaining(['/app/', '/app/today/', '/app/cases/', '/app/case/', '/app/cause-list/']));
    expect(Object.keys(listeners).sort()).toEqual(['activate', 'fetch', 'install']);
  });
});
