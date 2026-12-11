// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DICT } from '../../src/lib/i18n-dict';

const DIR = join(__dirname, '../../src/lib');
const files = readdirSync(DIR).filter((f) => /^i18n-.*\.ts$/.test(f));

describe('translation dictionaries', () => {
  it('define every key in one place only (a second definition would silently win)', () => {
    const where = new Map<string, string[]>();
    for (const f of files) {
      for (const m of readFileSync(join(DIR, f), 'utf8').matchAll(/^ {2}'([\w.-]+)':/gm)) where.set(m[1], [...(where.get(m[1]) ?? []), f]);
    }
    const twice = [...where].filter(([, fs]) => fs.length > 1).map(([k, fs]) => `${k} (${fs.join(', ')})`);
    expect(twice).toEqual([]);
  });

  it('have English and Urdu for every key, with the same {placeholders}', () => {
    // {s} is the English plural ending; Urdu words change instead.
    const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((h) => h !== 's').sort();
    // The client message carries both paragraphs and the link once, in the English one; the Urdu one points to it.
    const ALLOWED = new Set(['status.share.body']);
    const bad: string[] = [];
    for (const [k, e] of Object.entries(DICT)) {
      if (!e.en?.trim() || !e.ur?.trim()) bad.push(`${k}: empty`);
      else if (!ALLOWED.has(k) && holes(e.en).join() !== holes(e.ur).join()) bad.push(`${k}: ${holes(e.en)} vs ${holes(e.ur)}`);
    }
    expect(bad).toEqual([]);
  });
});
