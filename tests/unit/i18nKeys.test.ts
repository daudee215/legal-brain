// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PAY_METHODS } from '../../src/lib/cloud/payments';
import { DICT } from '../../src/lib/i18n-dict';
import { PLAN_IDS } from '../../src/lib/plans';

const SRC = join(__dirname, '../../src');
const DIR = join(SRC, 'lib');
const files = readdirSync(DIR).filter((f) => /^i18n-.*\.ts$/.test(f));

describe('translation dictionaries', () => {
  it('define every key in one place only (a second definition would silently win)', () => {
    const where = new Map<string, string[]>();
    for (const f of files) {
      for (const m of readFileSync(join(DIR, f), 'utf8').matchAll(/^ {2}(['"])(.+?)\1:/gm)) where.set(m[2], [...(where.get(m[2]) ?? []), f]);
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

  it('have every key the screens ask for (a missing one shows English to an Urdu reader)', () => {
    const used = new Map<string, string>();
    for (const f of readdirSync(SRC, { recursive: true, encoding: 'utf8' }).filter((x) => /\.tsx?$/.test(x))) {
      const code = readFileSync(join(SRC, f), 'utf8');
      // t('key' …), tr("key" …) and t(solo ? 'one' : 'other')
      for (const m of code.matchAll(/\btr?\(\s*(['"])([^'"]+)\1/g)) used.set(m[2], f);
      for (const m of code.matchAll(/\btr?\(\s*[^'"`,;]*\?\s*'([^']+)'\s*:\s*'([^']+)'/g)) [m[1], m[2]].forEach((k) => used.set(k, f));
    }
    // Keys built from a value, e.g. t(`plan.${plan}`).
    for (const p of PLAN_IDS) for (const k of [`plan.${p}`, `plan.${p}.tag`, `plan.seats.${p}`]) used.set(k, 'PlanCard.tsx');
    for (const m of PAY_METHODS) used.set(`pay.method.${m.id}`, 'PayCard.tsx');
    for (const s of ['pending', 'approved', 'rejected', 'refunded']) used.set(`pay.status.${s}`, 'PayCard.tsx');
    expect(used.size).toBeGreaterThan(1000);
    expect([...used].filter(([k]) => !(k in DICT)).map(([k, f]) => `${k} (${f})`)).toEqual([]);
  });
});
