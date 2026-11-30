#!/usr/bin/env node
/**
 * After `npm run build`: lock every judgment's full text in the built site (out/caselaw/<court>/<id>.json), so it can
 * be read only through the app by a signed-in lawyer (supabase/functions/caselaw-key hands out each file's key).
 * The lists (index.json) and the most-cited precedents stay open: they hold titles, case numbers and short summaries.
 *
 *   CASELAW_KEY=<64 hex chars> node scripts/lock-caselaw.mjs out
 *
 * Without CASELAW_KEY it changes nothing and says so, so a missing secret never breaks a deploy.
 * The repository's own copy (public/caselaw) is never touched: search, precedents and imports keep using it.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { judgmentKey, lockJson } from './lib/caselaw-lock.mjs';

const root = join(process.argv[2] ?? 'out', 'caselaw');
const master = (process.env.CASELAW_KEY ?? '').trim();

if (!master) {
  console.log('CASELAW_KEY is not set: judgment texts are published unlocked.');
  process.exit(0);
}

let locked = 0;
let skipped = 0;
for (const court of await readdir(root, { withFileTypes: true })) {
  if (!court.isDirectory()) continue;
  const dir = join(root, court.name);
  for (const name of await readdir(dir)) {
    if (!name.endsWith('.json') || name === 'index.json') continue;
    const path = join(dir, name);
    const text = await readFile(path, 'utf8');
    if (text.startsWith('{"lock":')) {
      skipped++;
      continue;
    }
    const id = name.slice(0, -'.json'.length);
    await writeFile(path, JSON.stringify(await lockJson(await judgmentKey(master, id), text)));
    locked++;
  }
}
console.log(`Locked ${locked} judgment texts${skipped ? ` (${skipped} already locked)` : ''}.`);
