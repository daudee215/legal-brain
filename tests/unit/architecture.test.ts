import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { samplePractice } from '../fixtures/samplePractice';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(p) ? [p] : [];
  });
}

/** Words that only ever appeared in invented sample content. */
const INVENTED = ['(illustrative)', 'Illustrative', 'Demo News', '@example.pk', 'Ayesha Khan', 'Muhammad Usman', 'Khan & Associates'];

describe('architecture', () => {
  it('pages and components read data only through src/lib/repo.ts (the library allowed only for generateStaticParams)', () => {
    const offenders = [...walk('src/app'), ...walk('src/components')].filter((f) => {
      const src = readFileSync(f, 'utf8');
      if (!/from ['"][./]*\/?data\/library['"]/.test(src)) return false;
      // a route file may use the library only to list ids for generateStaticParams
      return !/generateStaticParams/.test(src);
    });
    expect(offenders).toEqual([]);
  });

  it('nothing under src imports the test fixtures', () => {
    const offenders = walk('src').filter((f) => /from ['"][^'"]*fixtures\//.test(readFileSync(f, 'utf8')) || /tests\/fixtures/.test(readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  it('src/data ships no invented content', () => {
    for (const f of walk('src/data')) {
      const src = readFileSync(f, 'utf8');
      for (const word of INVENTED) expect(src.includes(word), `${f} contains "${word}"`).toBe(false);
    }
  });

  it('no source file names the invented sample people or "Demo News"', () => {
    for (const f of walk('src')) {
      const src = readFileSync(f, 'utf8');
      for (const word of ['Ayesha Khan', 'Muhammad Usman', 'Demo News', 'Khan & Associates', '(illustrative)']) expect(src.includes(word), `${f} contains "${word}"`).toBe(false);
    }
  });

  it('the sample practice names no real judges — benches are anonymised', () => {
    for (const c of samplePractice.cases) expect(c.judge).not.toMatch(/Justice\s+[A-Z][a-z]+/);
  });
});
