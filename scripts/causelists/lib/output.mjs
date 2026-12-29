/**
 * Day files and the index under public/cause-lists/:
 *   <court>/<YYYY-MM-DD>.json = { court, date, fetchedAt, source, missing?, entries: [...] } or { …, lines: [...] }
 *   index.json                = { generatedAt, files: [{ court, date, count, fetchedAt, path, missing? }], checks: [...] }
 *
 * `missing` names the parts of the court (a seat, a courtroom) the last fetch could not read. Their rows are kept from
 * the fetch before and carry their own, older `fetchedAt`.
 *
 * `checks` says what the last try for each court and day brought, whether or not there is a file:
 *   { court, date, at, result: 'ok' | 'none' | 'failed', reason?, fails?, told? }
 * 'none' = the court itself says it has no list; 'failed' = we could not find out. `reason` is there when something went
 * wrong, `fails` counts such tries in a row and `told` means the owner has been told.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const DAY_FILE = /^[a-z][a-z0-9-]{1,40}\/\d{4}-\d{2}-\d{2}\.json$/;

export function readDay(file) {
  try {
    const j = JSON.parse(readFileSync(file, 'utf8'));
    if (!j || typeof j.court !== 'string' || typeof j.date !== 'string') return null;
    if (!Array.isArray(j.entries) && !Array.isArray(j.lines)) return null;
    return j;
  } catch {
    return null;
  }
}

/** The part of its court a row belongs to, in the words an adapter uses for a part it could not read. */
export function partOf(court, entry) {
  if (court !== 'lhc') return entry.bench;
  return /\((Bahawalpur|Multan|Rawalpindi)\)$/.exec(entry.bench ?? '')?.[1] ?? 'Lahore';
}

/** A fetch that missed part of a court must not wipe what the fetch before it read there: those rows are kept, with their time. */
function keepMissing(body, earlier) {
  if (!body.missing?.length || !body.entries || !earlier?.entries) return body;
  const key = (e) => `${partOf(body.court, e)}|${e.caseNo}`;
  const have = new Set(body.entries.map(key));
  const kept = earlier.entries
    .filter((e) => body.missing.includes(partOf(body.court, e)) && !have.has(key(e)))
    .map((e) => ({ ...e, fetchedAt: e.fetchedAt ?? earlier.fetchedAt }));
  return { ...body, entries: [...body.entries, ...kept] };
}

export function writeDay(outDir, court, date, result, now = new Date()) {
  const dir = join(outDir, court);
  const file = join(dir, `${date}.json`);
  mkdirSync(dir, { recursive: true });
  let body = { court, date, fetchedAt: now.toISOString(), source: result.source };
  if (result.missing?.length) body.missing = result.missing;
  if (result.entries) body.entries = result.entries;
  else body.lines = result.lines;
  body = keepMissing(body, readDay(file));
  writeFileSync(file, JSON.stringify(body));
  return body;
}

/** Take day files from another fetch (e.g. the Pakistan runner's artifact); the newer fetchedAt wins. */
export function mergeFrom(srcDir, outDir) {
  if (!srcDir || !existsSync(srcDir)) return 0;
  let n = 0;
  for (const court of readdirSync(srcDir, { withFileTypes: true })) {
    if (!court.isDirectory()) continue;
    for (const f of readdirSync(join(srcDir, court.name))) {
      const rel = `${court.name}/${f}`;
      if (!DAY_FILE.test(rel)) continue;
      const incoming = readDay(join(srcDir, rel));
      if (!incoming) continue;
      const existing = readDay(join(outDir, rel));
      if (existing && existing.fetchedAt >= incoming.fetchedAt) continue;
      mkdirSync(join(outDir, court.name), { recursive: true });
      writeFileSync(join(outDir, rel), JSON.stringify(keepMissing(incoming, existing)));
      n++;
    }
  }
  return n;
}

/** The checks recorded in a folder's index.json ([] when there is none, or it is from before checks were kept). */
export function readChecks(dir) {
  try {
    const { checks } = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
    return Array.isArray(checks) ? checks.filter((c) => typeof c?.court === 'string' && typeof c.date === 'string' && typeof c.at === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Record one try, counting how many in a row went wrong.
 * @param {any[]} checks
 * @param {{ court: string, date: string, at: string, result: string, reason?: string }} check
 */
export function noteCheck(checks, { court, date, at, result, reason }) {
  const before = checks.find((c) => c.court === court && c.date === date);
  const wrong = reason ? { reason, fails: (before?.fails ?? 0) + 1, ...(before?.told ? { told: true } : {}) } : {};
  return [...checks.filter((c) => c !== before), { court, date, at, result, ...wrong }];
}

/** Add another fetch's checks; one already counted (the same or an older time) is left alone. */
export function mergeChecks(checks, incoming) {
  let out = checks;
  for (const c of incoming) {
    const before = out.find((x) => x.court === c.court && x.date === c.date);
    if (!before || before.at < c.at) out = noteCheck(out, c);
  }
  return out;
}

/** Delete day files dated before `keepFrom` (YYYY-MM-DD) and rebuild index.json from what is left. */
export function pruneAndIndex(outDir, keepFrom, now = new Date(), checks = []) {
  mkdirSync(outDir, { recursive: true });
  const files = [];
  for (const court of readdirSync(outDir, { withFileTypes: true })) {
    if (!court.isDirectory()) continue;
    for (const f of readdirSync(join(outDir, court.name))) {
      const rel = `${court.name}/${f}`;
      const path = join(outDir, rel);
      if (!DAY_FILE.test(rel)) continue;
      const date = f.slice(0, 10);
      const day = readDay(path);
      if (!day || date < keepFrom) {
        rmSync(path, { force: true });
        continue;
      }
      files.push({
        court: court.name,
        date,
        count: (day.entries ?? day.lines).length,
        fetchedAt: day.fetchedAt,
        path: rel,
        ...(day.missing?.length ? { missing: day.missing } : {}),
      });
    }
  }
  const byDay = (a, b) => a.court.localeCompare(b.court) || a.date.localeCompare(b.date);
  files.sort(byDay);
  const index = { generatedAt: now.toISOString(), files, checks: checks.filter((c) => c.date >= keepFrom).sort(byDay) };
  writeFileSync(join(outDir, 'index.json'), JSON.stringify(index, null, 1));
  return index;
}
