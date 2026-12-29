// @vitest-environment node
/** The scheduled refreshes of judgments and laws: nothing that was fetched is lost, and nothing goes stale in silence. */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { prunable } from '../../scripts/ci/prune-judgment-cache.mjs';
import { nothingNew, oldLists } from '../../scripts/ci/statutes-refresh.mjs';

const json = (...path: string[]) => JSON.parse(readFileSync(join(...path), 'utf8'));
const flow = (name: string) => readFileSync(join('.github/workflows', `${name}.yml`), 'utf8').replace(/\r\n/g, '\n');
/** The shell lines of a workflow's step. */
const script = (text: string, step: string) =>
  text.slice(text.indexOf(`- name: ${step}\n`)).match(/\n {8}run: \|\n((?: {10}.*\n|\n)+)/)![1].replace(/^ {10}/gm, '');

const meta = (over: Record<string, unknown> = {}) => ({
  generatedAt: '2026-12-10T12:47:21.756Z',
  sources: [
    { id: 'federal', name: 'Pakistan Code', status: 'ok', count: 1036, checkedAt: '2026-12-10T12:47:21.756Z', updatedAt: '2026-12-10T12:47:21.756Z', ...over },
    { id: 'sindh', name: 'Sindh Code', status: 'failed', error: 'HTTP 503', count: 1531, checkedAt: '2026-12-10T12:47:21.756Z', updatedAt: '2026-11-29T12:47:21.756Z' },
    { id: 'punjab', name: 'Punjab Code', status: 'unreachable', error: 'did not answer (UND_ERR_CONNECT_TIMEOUT)', count: 0 },
  ],
});

describe('laws refresh', () => {
  it('drops a run that only moved dates, or in which a site was down', () => {
    const down = meta({ status: 'unreachable', error: 'did not answer (ETIMEDOUT)', checkedAt: '2027-01-02T03:00:00.000Z' });
    expect(nothingNew(meta(), { ...meta(), generatedAt: '2027-01-02T03:00:00.000Z' })).toBe(true);
    expect(nothingNew(meta(), down)).toBe(true);
  });

  it('keeps a change of count, and a site that answers again', () => {
    expect(nothingNew(meta(), meta({ count: 1037 }))).toBe(false);
    expect(nothingNew(meta({ status: 'failed', error: 'HTTP 403' }), meta())).toBe(false);
  });

  it('names a list nobody has read for 60 days, but not a site with no list at all', () => {
    expect(oldLists(meta(), new Date('2027-01-02T03:00:00Z'))).toEqual([]);
    expect(oldLists(meta(), new Date('2027-02-02T03:00:00Z'))).toEqual(['Sindh Code (last read 2026-11-29)']);
    expect(oldLists(meta({ updatedAt: undefined }), new Date('2027-01-02T03:00:00Z'))).toEqual(['Pakistan Code (last read never)']);
  });

  it('turns the run red for an old list only after what did arrive was offered', () => {
    const text = flow('statutes-refresh');
    expect(script(text, 'Drop a change in which no law changed')).toContain('node scripts/ci/statutes-refresh.mjs');
    expect(text.indexOf("if: steps.lists.outputs.old != ''")).toBeGreaterThan(text.indexOf('peter-evans/create-pull-request'));
  });
});

const made: string[] = [];
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })));
const BASH = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash';

describe('judgments refresh', () => {
  it('removes only the PDFs of judgments the library holds', () => {
    const ids = new Set(['phc-11', 'phc-12']);
    expect(prunable(['11.pdf', '12.html', '13.pdf', '14.none', 'listing.json'], 'phc', ids)).toEqual(['11.pdf', '12.html']);
    expect(prunable(['11.pdf'], 'ihc', ids)).toEqual([]);
  });

  /** The workflow's own fetch step in an empty folder, with stand-ins for the courts' sites and the importers. */
  function refresher() {
    const root = mkdtempSync(join(tmpdir(), 'refresh-'));
    made.push(root);
    const courts = ['shc', 'ihc', 'phc', 'lhc'];
    mkdirSync(join(root, 'scripts/ci'), { recursive: true });
    copyFileSync('scripts/ci/prune-judgment-cache.mjs', join(root, 'scripts/ci/prune-judgment-cache.mjs'));
    writeFileSync(join(root, 'scripts/ocr-scans.mjs'), '');
    const shared = `import fs from 'node:fs'; const court = process.argv[1].match(/-(\\w+)-judgments/)[1]; const dir = process.argv[2] + '/pdf';
      const index = 'public/caselaw/' + court + '/index.json'; const rows = JSON.parse(fs.readFileSync(index, 'utf8')); const ids = new Set(rows.map((r) => r.id));\n`;
    for (const c of courts) {
      writeFileSync(join(root, `scripts/fetch-${c}-judgments.mjs`), `${shared}fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(process.argv[2] + '/listing.json', '[]');
        fs.appendFileSync('calls.txt', court + ' ' + process.argv.slice(3).join(' ') + '\\n');
        for (const n of process.env.LISTED.split(',')) if (!ids.has(court + '-' + n)) fs.writeFileSync(dir + '/' + n + '.pdf', '');`);
      writeFileSync(join(root, `scripts/import-${c}-judgments.mjs`), `${shared}for (const f of fs.readdirSync(dir)) if (!ids.has(court + '-' + f.slice(0, -4))) rows.push({ id: court + '-' + f.slice(0, -4) });
        fs.writeFileSync(index, JSON.stringify(rows));`);
      mkdirSync(join(root, 'public/caselaw', c), { recursive: true });
    }
    const index = join(root, 'public/caselaw/shc/index.json');
    const run = script(flow('judgments-refresh'), 'Fetch and import new judgments');
    return {
      calls: () => readFileSync(join(root, 'calls.txt'), 'utf8').trim().split('\n'),
      cached: (n: string) => existsSync(join(root, '.cache/judgments/shc/pdf', `${n}.pdf`)),
      /** One week: starts from main's list, returns the Sindh ids of the pull request. */
      week(main: string[], listed: string, siteUp = true): string[] {
        for (const c of courts) writeFileSync(join(root, 'public/caselaw', c, 'index.json'), JSON.stringify(c === 'shc' ? main.map((id) => ({ id })) : []));
        const r = spawnSync(BASH, ['-e', '-c', `curl() { return ${siteUp ? 0 : 28}; }\ngit() { :; }\n${run}`], { cwd: root, env: { ...process.env, LIMIT: '400', LISTED: listed }, encoding: 'utf8' });
        expect(r.status, r.stderr).toBe(0);
        return json(index).map((r: { id: string }) => r.id);
      },
    };
  }

  it('keeps the weeks nobody has merged yet in the pull request', { timeout: 60_000 }, () => {
    const r = refresher();
    expect(r.week(['shc-1'], '1,2')).toEqual(['shc-1', 'shc-2']);
    // Not merged: main still ends at 1, and the court now lists only 3.
    expect(r.week(['shc-1'], '3')).toEqual(['shc-1', 'shc-2', 'shc-3']);
    // Not even when the court's site is down that week.
    expect(r.week(['shc-1'], '', false)).toEqual(['shc-1', 'shc-2', 'shc-3']);
    // Merged: they are main's now, and leave the cache.
    expect(r.week(['shc-1', 'shc-2', 'shc-3'], '4')).toEqual(['shc-1', 'shc-2', 'shc-3', 'shc-4']);
    expect([r.cached('2'), r.cached('3'), r.cached('4')]).toEqual([false, false, true]);
  });

  it('asks Islamabad for every filing year, newest first', { timeout: 60_000 }, () => {
    const r = refresher();
    r.week([], '1');
    const years = r.calls().find((c) => c.startsWith('ihc'))!.match(/--years=(\S+)/)![1].split(',').map(Number);
    const now = new Date().getUTCFullYear();
    expect(years).toEqual(Array.from({ length: now - 2006 }, (_, i) => now - i));
  });

  it('reads results and removes personal numbers before the indexes are made', () => {
    const text = flow('judgments-refresh');
    const at = (part: string) => text.indexOf(`run: ${part}`);
    expect(at('node scripts/fill-outcomes.mjs && node scripts/redact-library.mjs')).toBeGreaterThan(at('node scripts/fill-sections.mjs'));
    expect(at('npm run precedents')).toBeGreaterThan(at('node scripts/fill-outcomes.mjs'));
    expect(at('npm run fulltext')).toBeGreaterThan(at('node scripts/fill-outcomes.mjs'));
  });

  it('takes more a week than Sindh adds, and updates Smart search with the rest', () => {
    const text = flow('judgments-refresh');
    expect(Number(/inputs\.limit \|\| '(\d+)'/.exec(text)![1])).toBeGreaterThan(351); // the most listed in a week, 5–12 Dec 2026
    expect(script(text, 'Rebuild the Smart search index')).toContain('npm run embeddings');
    for (const path of ['public/search/*.bin', 'public/search/*.ids.json', 'public/search/meta.json']) expect(text.split('add-paths:')[1]).toContain(path);
  });
});

/**
 * The two search indexes find a judgment only when it is in them. After adding judgments by hand: `npm run fulltext`
 * and `npm run embeddings`, then commit public/search. A push that fails here is not published.
 */
const MISSING_ALLOWED = 0.02;
it.each(['public/search/caselaw.ids.json', 'public/search/fulltext/docs.json'])('%s knows the library', (index) => {
  const known = new Set<string>(json(index).ids);
  const ids = ['sc', 'lhc', 'shc', 'ihc', 'phc', 'gbsac', 'pakistancaselaw']
    .filter((c) => existsSync(join('public/caselaw', c, 'index.json')))
    .flatMap((c) => json('public/caselaw', c, 'index.json').map((j: { id: string }) => j.id)) as string[];
  expect(ids.filter((id) => !known.has(id)).length / ids.length).toBeLessThan(MISSING_ALLOWED);
});
