// @vitest-environment node
/** The scripts that make the search files from the library: each must still run when the app's own code changes. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { sectionTexts } from '../../scripts/build-embeddings.mjs';
import { statutes } from '../../src/data/library';
import { decodePrecedents, type RawPrecedents } from '../../src/lib/precedents';

describe('Smart search index', () => {
  it('reads every summarised section out of src/data/library.ts', () => {
    const ids = statutes.flatMap((s) => s.sections.map((x) => `${s.id}#${x.no}`));
    expect(ids.length).toBeGreaterThan(20);
    expect(sectionTexts().map((s) => s.id)).toEqual(ids);
  });
});

describe('Most cited list', () => {
  const root = mkdtempSync(join(tmpdir(), 'precedents-'));
  afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

  it('is written in the version whose "overruled" counts the app shows', () => {
    const dir = join(root, 'public/caselaw/lhc');
    mkdirSync(dir, { recursive: true });
    const row = { id: 'lhc-1', title: 'Aslam v. Bashir', caseNo: 'W.P. 1/2020', date: '2020-01-01' };
    writeFileSync(join(dir, 'index.json'), JSON.stringify([row]));
    writeFileSync(join(dir, 'lhc-1.json'), JSON.stringify({ id: 'lhc-1', body: ['The view taken in PLD 2001 SC 1 was overruled.', 'The objection was overruled in view of 2015 SCMR 456.'] }));
    const build = () => execFileSync(process.execPath, [resolve('scripts/build-precedents.mjs')], { cwd: root, stdio: 'pipe' });
    const file = () => readFileSync(join(root, 'public/caselaw/precedents.json'), 'utf8');
    build();
    const first = file();
    const counts = Object.fromEntries(decodePrecedents(JSON.parse(first) as RawPrecedents).list.map((p) => [p.citation, p.treatment.overruled]));
    expect(counts).toEqual({ 'PLD 2001 SC 1': 1, '2015 SCMR 456': 0 });
    build();
    expect(file()).toBe(first); // nothing new, so nothing to offer
  });
});
