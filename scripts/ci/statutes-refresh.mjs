/**
 * The monthly laws refresh, once `npm run statutes` is done: is its change worth a pull request, and which official
 * lists have not been read for too long? Most of the official sites do not answer GitHub's servers, so a run that read
 * nothing new is normal; a list that nobody has read for two months is not.
 *
 *   node scripts/ci/statutes-refresh.mjs     exit 0: no law changed, exit 1: there is something to review
 *
 * Writes `old=<names>` to $GITHUB_OUTPUT when a list is too old, for the step that turns the run red.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const META = 'public/statutes/meta.json';
/** What moves in meta.json without any law changing: the dates, and how the last try went. */
const PASSING = new Set(['generatedAt', 'checkedAt', 'updatedAt', 'error', 'status']);

const lasting = (meta) => JSON.stringify(meta, (key, value) => (PASSING.has(key) ? undefined : value));

/** True when no count moved and no site answered that had failed before: a site that is down now changes no law. */
export function nothingNew(before, after) {
  const was = new Map(before.sources.map((s) => [s.id, s.status]));
  return lasting(before) === lasting(after) && !after.sources.some((s) => s.status === 'ok' && was.get(s.id) !== 'ok');
}

/** The lists shown to lawyers that were last read more than `days` ago, each with the date. */
export function oldLists(meta, now = new Date(), days = 60) {
  return meta.sources
    .filter((s) => s.count > 0 && !(now.getTime() - Date.parse(s.updatedAt) <= days * 86_400_000))
    .map((s) => `${s.name} (last read ${s.updatedAt?.slice(0, 10) ?? 'never'})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const after = JSON.parse(fs.readFileSync(META, 'utf8'));
  const old = oldLists(after).join(', ');
  if (old) console.log(`Too old: ${old}`);
  if (old && process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `old=${old}\n`);
  const lists = execFileSync('git', ['status', '--porcelain', '--', 'public/statutes', `:(exclude)${META}`], { encoding: 'utf8' }).trim();
  const before = JSON.parse(execFileSync('git', ['show', `HEAD:${META}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
  const nothing = !lists && nothingNew(before, after);
  console.log(nothing ? 'No law changed.' : `To review: ${lists || META}`);
  process.exit(nothing ? 0 : 1);
}
