#!/usr/bin/env node
/**
 * Fetch published cause lists into public/cause-lists/ (see lib/output.mjs for the file format).
 *
 *   node scripts/causelists/fetch.mjs                       # courts reachable from anywhere, today + next court day
 *   node scripts/causelists/fetch.mjs --courts ihc,phc --dates 2026-11-24
 *   PK_NETWORK=1 node scripts/causelists/fetch.mjs --pk --out pk-out   # Pakistan-only courts (self-hosted runner)
 *   node scripts/causelists/fetch.mjs --merge-from .pk-causelists      # also take files fetched by the PK runner
 *   node scripts/causelists/fetch.mjs --group sindh-district --day next --out sd-out   # Karachi district courts (own workflow)
 *
 * --merge-from takes a comma-separated list of directories. --day (today | next) fetches one district-court day.
 *
 * Courts are fetched one at a time with a pause between requests. Every adapter fails soft: an error is logged and
 * recorded in index.json ("checks", see lib/output.mjs), nothing is written for that court/day and the others carry on.
 * The process always exits 0 so it can never break the deploy. Day files older than KEEP_DAYS are pruned. index.json is
 * rebuilt after every court, so a run that is cut short still leaves a complete site.
 *
 * --tell hands the courts that went wrong twice running to the workflow (output "problems"), which tells the owner once.
 */
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addDays, log, pktToday, readableCaseNo, sleep, targetDays } from './lib/common.mjs';
import { mergeChecks, mergeFrom, noteCheck, partOf, pruneAndIndex, readChecks, writeDay } from './lib/output.mjs';
import { fetchIhc } from './adapters/ihc.mjs';
import { fetchFcc } from './adapters/fcc.mjs';
import { fetchPhc } from './adapters/phc.mjs';
import { fetchShc } from './adapters/shc.mjs';
import { fetchSc } from './adapters/sc.mjs';
import { fetchLhc, fetchPunjab } from './adapters/pakistan-only.mjs';
import { districtDay, fetchSindhDistrict, SINDH_DISTRICTS } from './adapters/sindh-district.mjs';

const KEEP_DAYS = 5;
/** Start no more courts after this long: the deploy stops the step at 15 minutes. (The Karachi group keeps its own time.) */
const MAX_MS = 10 * 60_000;
/** The Pakistan and Karachi jobs run every day: this long without a try means the job, or the PC it runs on, is off. */
const SILENT_MS = 48 * 3_600_000;

/**
 * File court ids are the app's court ids (src/data/courts.ts).
 * Courts with a `group` are slow and fetched by their own workflow: they only run when that group is asked for.
 */
export const COURTS = [
  { id: 'ihc', fetch: (d) => fetchIhc(d, 'ihc') },
  { id: 'ict-east', fetch: (d) => fetchIhc(d, 'ict-east') },
  { id: 'ict-west', fetch: (d) => fetchIhc(d, 'ict-west') },
  { id: 'phc', fetch: (d) => fetchPhc(d) },
  { id: 'phc-abbottabad', fetch: (d) => fetchPhc(d, { court: 'phc-abbottabad' }) },
  { id: 'phc-dikhan', fetch: (d) => fetchPhc(d, { court: 'phc-dikhan' }) },
  { id: 'phc-mingora', fetch: (d) => fetchPhc(d, { court: 'phc-mingora' }) },
  { id: 'phc-bannu', fetch: (d) => fetchPhc(d, { court: 'phc-bannu' }) },
  // scp.gov.pk answers 403 to GitHub's servers abroad (checked 11 Dec 2026); fetched by the Pakistan runner.
  { id: 'sc', pk: true, fetch: (d) => fetchSc(d) },
  { id: 'fcc', fetch: (d) => fetchFcc(d) },
  { id: 'shc', fetch: (d) => fetchShc(d) },
  { id: 'lhc', pk: true, fetch: (d) => fetchLhc(d) },
  { id: 'cjl', pk: true, fetch: (d) => fetchPunjab(d) },
  ...SINDH_DISTRICTS.map((x) => ({ id: x.id, group: 'sindh-district', fetch: (d) => fetchSindhDistrict(d, x.id) })),
];

function args(argv) {
  const out = { courts: null, dates: null, out: 'public/cause-lists', pk: false, mergeFrom: null, group: null, day: null, tell: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--courts') out.courts = argv[++i].split(',').map((s) => s.trim());
    else if (a === '--dates') out.dates = argv[++i].split(',').map((s) => s.trim());
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--pk') out.pk = true;
    else if (a === '--merge-from') out.mergeFrom = argv[++i];
    else if (a === '--group') out.group = argv[++i];
    else if (a === '--day') out.day = argv[++i];
    else if (a === '--tell') out.tell = true;
  }
  return out;
}

/** Which courts a run covers: named ones, one slow group, the Pakistan-only ones, or (default) all the rest. */
export function chooseCourts(opt) {
  return COURTS.filter((c) =>
    opt.courts ? opt.courts.includes(c.id) : opt.group ? c.group === opt.group : opt.pk ? c.pk : !c.pk && !c.group,
  );
}

/**
 * What is wrong with a list that was fetched, if anything: parts missing, or case numbers the app cannot read.
 * @param {{ court: string, entries?: { caseNo: string, bench?: string }[], missing?: string[] }} list
 */
export function problemWith({ court, entries, missing = [] }) {
  const said = missing.length ? [`could not be read: ${missing.slice(0, 5).join('; ')}${missing.length > 5 ? ` and ${missing.length - 5} more` : ''}`] : [];
  const rows = new Map(); // Lahore's seats write their numbers in different ways, so each is judged on its own
  for (const e of entries ?? []) {
    const part = court === 'lhc' ? partOf(court, e) : court;
    const n = rows.get(part) ?? { all: 0, bad: 0 };
    n.all++;
    if (!readableCaseNo(e.caseNo)) n.bad++;
    rows.set(part, n);
  }
  for (const [part, { all, bad }] of rows) if (bad > Math.max(2, all / 10)) said.push(`${bad} of ${all} case numbers at ${part} are in a form the app cannot read`);
  return said.join('; ') || undefined;
}

/** The jobs this run only merges from: note the ones that have not asked their court for two days. */
function noteSilent(checks, days, now) {
  let out = checks;
  for (const { id } of COURTS.filter((c) => c.pk || c.group)) {
    const last = checks.filter((c) => c.court === id).map((c) => c.at).sort().at(-1);
    if (!last || now - Date.parse(last) < SILENT_MS) continue;
    for (const date of days) out = noteCheck(out, { court: id, date, at: last, result: 'failed', reason: `not asked since ${last.slice(0, 10)}` });
  }
  return out;
}

export async function run(argv = process.argv.slice(2)) {
  const opt = args(argv);
  const days = opt.dates ?? (opt.day ? [districtDay(opt.day)] : targetDays());
  const pkNet = process.env.PK_NETWORK === '1';
  const chosen = chooseCourts(opt);
  const summary = [];
  const startedAt = Date.now();
  let checks = readChecks(opt.out);
  const publish = () => {
    try {
      return pruneAndIndex(opt.out, addDays(pktToday(), -(KEEP_DAYS - 1)), new Date(), checks);
    } catch (e) {
      log('index', `failed — ${e.message}`);
      return null;
    }
  };

  for (const dir of (opt.mergeFrom ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    try {
      const n = mergeFrom(dir, opt.out);
      checks = mergeChecks(checks, readChecks(dir));
      log('merge', `${n} file(s) taken from ${dir}`);
    } catch (e) {
      log('merge', `${dir} skipped: ${e.message}`);
    }
  }

  // Before any court is asked: if this step is stopped half-way, what was already published is still listed.
  publish();

  for (const court of chosen) {
    if (court.pk && !pkNet) {
      log(court.id, 'skipped: only reachable from Pakistan (set PK_NETWORK=1 on the Pakistan runner)');
      continue;
    }
    for (const date of days) {
      const note = (result, reason) => {
        checks = noteCheck(checks, { court: court.id, date, at: new Date().toISOString(), result, reason });
        if (reason) log(court.id, `${date}: ${result === 'failed' ? 'failed — ' : ''}${reason}`);
      };
      if (!opt.group && Date.now() - startedAt > MAX_MS) {
        note('failed', 'no time left in this run');
        continue;
      }
      try {
        const result = await court.fetch(date);
        if (result) {
          const body = writeDay(opt.out, court.id, date, result);
          const n = (body.entries ?? body.lines).length;
          log(court.id, `${date}: ${n} ${body.entries ? 'entries' : 'lines'}`);
          summary.push({ court: court.id, date, count: n });
          note('ok', problemWith({ ...result, court: court.id }));
        } else if (result === null) {
          note('none');
        }
      } catch (e) {
        note('failed', String(e?.message ?? e).replace(/\s+/g, ' ').slice(0, 200));
      }
      publish();
      await sleep(1500);
    }
  }

  if (opt.mergeFrom) checks = noteSilent(checks, days, Date.now());
  const due = opt.tell && process.env.GITHUB_OUTPUT ? checks.filter((c) => c.fails >= 2 && !c.told) : [];
  if (due.length) {
    appendFileSync(process.env.GITHUB_OUTPUT, `problems=${due.map((c) => `${c.court} ${c.date}: ${c.reason}`).join(' | ')}\n`);
    checks = checks.map((c) => (due.includes(c) ? { ...c, told: true } : c));
  }
  const index = publish();
  if (index) log('index', `${index.files.length} day file(s) published`);
  return summary;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  run()
    .catch((e) => console.error('[causelists] unexpected error', e))
    .finally(() => process.exit(0));
}
