#!/usr/bin/env node
/**
 * Bring back the cause lists the live site already publishes, so a fresh deploy keeps the last few days
 * without committing data to git:  node scripts/causelists/restore.mjs [--site https://wakeelpropk.com] [--out public/cause-lists]
 * A missing index (first deploy) or any failed file is ignored, after a few tries. Always exits 0.
 * The index is written too: it holds what the last tries for each court brought, and stands in if the fetch step fails.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { USER_AGENT, log, sleep } from './lib/common.mjs';
import { DAY_FILE } from './lib/output.mjs';

async function get(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return JSON.parse(await res.text());
    } catch (e) {
      if (i >= tries) throw e;
      await sleep(3000 * i);
    }
  }
}

export async function restore(site, out) {
  let index;
  try {
    index = await get(`${site}/cause-lists/index.json`);
  } catch (e) {
    log('restore', `no published index (${e.message}) — starting empty`);
    return 0;
  }
  const files = [];
  for (const f of Array.isArray(index?.files) ? index.files : []) {
    if (typeof f?.path !== 'string' || !DAY_FILE.test(f.path)) continue;
    try {
      const body = await get(`${site}/cause-lists/${f.path}`);
      const dest = join(out, f.path);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, JSON.stringify(body));
      files.push(f);
    } catch (e) {
      log('restore', `${f.path}: ${e.message}`);
    }
  }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'index.json'), JSON.stringify({ ...index, files }, null, 1));
  log('restore', `${files.length} day file(s) restored from ${site}`);
  return files.length;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const argv = process.argv.slice(2);
  const flag = (name, dflt) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : dflt;
  };
  const site = (flag('--site', process.env.SITE_URL || 'https://wakeelpropk.com') || '').replace(/\/$/, '');
  restore(site, flag('--out', 'public/cause-lists'))
    .catch((e) => log('restore', `failed — ${e.message}`))
    .finally(() => process.exit(0));
}
