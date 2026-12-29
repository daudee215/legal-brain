/** The big lists are asked for with the version next.config.ts gave them: the offline worker keeps only those (public/sw.js). */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import nextConfig from '../../next.config';

const asked: string[] = [];
async function askForAll() {
  vi.resetModules();
  asked.length = 0;
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    const path = url.split('?')[0];
    return new Response(path === '/statutes/meta.json' ? readFileSync('public/statutes/meta.json') : path.includes('/statutes/') || path.endsWith('/index.json') ? '[]' : path.endsWith('/precedents.json') ? '{"p":[]}' : '{"l":{}}');
  });
  const [{ loadOfficialJudgments, loadSectionCounts }, { loadCitedPrecedents, loadCaseLinks }, { loadStatuteIndex }] = await Promise.all([
    import('../../src/lib/caselaw'),
    import('../../src/lib/precedents'),
    import('../../src/lib/statuteIndex'),
  ]);
  await Promise.all([loadOfficialJudgments(), loadSectionCounts(), loadCitedPrecedents(), loadCaseLinks(), loadStatuteIndex()]);
  return asked;
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('the addresses of the big lists', () => {
  it('each carries its version, except the file that says when the laws were checked', async () => {
    const versions = nextConfig.env!.NEXT_PUBLIC_LIST_VERSIONS!;
    vi.stubEnv('NEXT_PUBLIC_LIST_VERSIONS', versions);
    const urls = await askForAll();
    expect(urls.length).toBeGreaterThan(12); // seven courts, three lists made from them, the official codes
    expect(urls.filter((u) => !/\?v=[0-9a-f]{10}$/.test(u))).toEqual(['/statutes/meta.json']);
    expect(urls).toContain(`/caselaw/lhc/index.json?v=${(JSON.parse(versions) as Record<string, string>)['/caselaw/lhc/index.json']}`);
  });

  it('are the plain ones when there are no versions', async () => {
    vi.stubEnv('NEXT_PUBLIC_LIST_VERSIONS', '');
    expect((await askForAll()).filter((u) => u.includes('?'))).toEqual([]);
  });
});
