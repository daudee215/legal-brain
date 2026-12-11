// Checks that the live database's apply_half_patch (supabase/patch-saves.sql) gives exactly what the app's
// applyPatch (src/lib/cloud/patch.ts) gives, on a few hundred random edits. Read-only: it only runs a SELECT.
//
//   node scripts/patch-parity.mjs <supabase CLI (binary, or the npm package's dist/supabase.js)> <project ref>
//
// Needs Node 23.6+ (runs the app's TypeScript directly).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyPatch, makePatch } from '../src/lib/cloud/patch.ts';

const [cli, ref] = process.argv.slice(2);
if (!cli || !ref) {
  console.error('usage: node scripts/patch-parity.mjs <supabase CLI> <project ref>');
  process.exit(2);
}

let seed = 11;
const rnd = (n) => {
  seed = (seed * 1103515245 + 12345) % 2 ** 31;
  return seed % n;
};
const item = (id, v = 0) => ({ id, title: `Case ${id} — مقدمہ`, v, hearings: [{ date: '2026-12-14', note: "it's \"quoted\"" }] });

const cases = [];
for (let round = 0; round < 250; round++) {
  const base = { cases: Array.from({ length: rnd(25) }, (_, i) => item(`c${i}`)), diary: Array.from({ length: rnd(4) }, (_, i) => item(`d${i}`)) };
  if (round % 25 === 0) base.loose = [{ x: 1 }, { x: 2 }]; // no ids: whole-list replace
  const next = structuredClone(base);
  for (let e = rnd(6); e > 0; e--) {
    const list = rnd(4) ? next.cases : next.diary;
    const op = rnd(6);
    if (op === 0) list.push(item(`n${round}-${e}`));
    else if (op === 1) list.unshift(item(`f${round}-${e}`));
    else if (op === 2 && list.length) list.splice(rnd(list.length), 1);
    else if (op === 3 && list.length) list[rnd(list.length)].v++;
    else if (op === 4 && list.length > 1) list.reverse();
    else if (next.loose) next.loose = [{ x: rnd(9) }];
  }
  const patch = makePatch(base, next);
  cases.push([base, patch, applyPatch(base, patch)]);
}

const lit = (x) => `$j$${JSON.stringify(x)}$j$::jsonb`;
const sql = `select count(*) filter (where public.apply_half_patch(b, p) = e) as same, count(*) as total
from (values ${cases.map(([b, p, e]) => `(${lit(b)}, ${lit(p)}, ${lit(e)})`).join(',\n')}) v(b, p, e)`;

const dir = mkdtempSync(join(tmpdir(), 'parity-'));
try {
  const file = join(dir, 'parity.sql');
  writeFileSync(file, sql);
  const args = ['db', 'query', `--remote=${ref}`, '--read-only', '--file', file];
  // The npm CLI is a Node script (…/supabase/dist/supabase.js); Windows will not run .cmd wrappers without a shell.
  let out;
  try {
    out = cli.endsWith('.js') ? execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8' }) : execFileSync(cli, args, { encoding: 'utf8' });
  } catch (e) {
    console.error(`${e.stdout ?? ''}\n${e.stderr ?? ''}`.replace(/^Target:.*$/gm, '').trim().slice(0, 600) || e.message);
    process.exit(1);
  }
  const m = out.match(/"same":\s*(\d+)[\s\S]*?"total":\s*(\d+)|"total":\s*(\d+)[\s\S]*?"same":\s*(\d+)/);
  if (!m) throw new Error(`unexpected answer: ${out.slice(0, 400)}`);
  const same = Number(m[1] ?? m[4]);
  const total = Number(m[2] ?? m[3]);
  console.log(`${same} of ${total} edits rebuilt identically`);
  process.exit(same === total ? 0 : 1);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
