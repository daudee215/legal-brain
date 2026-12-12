import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INVENTED } from '../fixtures/invented';
import { savedSamplePractice } from '../fixtures/samplePractice';

/** Every data file under dir; none when the folder is absent (cause lists are fetched at deploy time, not committed). */
function files(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(json|txt|html)$/.test(n) ? [p] : [];
  });
}

describe('words that mark the made-up sample practice', () => {
  it('are in the sample practice or its news', () => {
    const sample = savedSamplePractice();
    for (const w of INVENTED.filter((x) => x !== 'Demo News')) expect(sample, w).toContain(w);
  });

  it('never occur in the real court and law data, so a fresh device can be checked for them', () => {
    const hits: string[] = [];
    for (const dir of ['public/caselaw', 'public/statutes', 'public/cause-lists', 'public/search']) {
      for (const f of files(dir)) {
        const text = readFileSync(f, 'utf8');
        for (const w of INVENTED) if (text.includes(w)) hits.push(`${w} in ${f}`);
      }
    }
    expect(hits).toEqual([]);
  }, 120_000); // reads every judgment and law file
});
