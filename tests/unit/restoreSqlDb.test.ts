// @vitest-environment node
/**
 * The restore files on a real, throwaway Postgres built from the setup files in the documented order. Nothing live is
 * touched. Skipped unless PG_BIN names a Postgres "bin" folder:
 *   PG_BIN="C:/Program Files/PostgreSQL/18/bin" npx vitest run tests/unit/restoreSqlDb.test.ts --maxWorkers=2
 * PG_PORT (default 54333) is optional.
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { renamePrivate } from '../../scripts/backup/rename-private.mjs';
import { chamberSql, restoreSql } from '../../scripts/backup/restore-sql.mjs';

const BIN = process.env.PG_BIN ?? '';
const PORT = process.env.PG_PORT ?? '54333';
const ENV = { ...process.env, PGCLIENTENCODING: 'UTF8', PGOPTIONS: '-c client_min_messages=error' };
const ORDER = /FILES="([^"]+)"/.exec(readFileSync('scripts/backup/drill/restore-drill.sh', 'utf8'))![1].split(/\s+/).filter(Boolean);

let work = '';
let db = '';
const server = ['-h', 'localhost', '-p', PORT, '-U', 'postgres'];
function psql(args: string[], input?: string, env = ENV) {
  const r = spawnSync(join(BIN, 'psql'), [...server, '-d', db, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', ...args], { input, env, encoding: 'utf8' });
  return { out: r.stdout.replace(/\r/g, '').trim(), err: r.stderr.trim() };
}
/** As the database owner. Throws on an error. */
function q(sql: string): string {
  const r = psql([], sql);
  if (r.err) throw new Error(r.err);
  return r.out;
}
/** As a signed-in person. */
const as = (uid: string, sql: string) =>
  q(`do $$ begin perform set_config('request.jwt.claim.sub', '${uid}', false); perform set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated","aal":"aal1"}', false); end $$; set role authenticated;\n${sql}`);
const signUp = (email: string, confirmed = true) =>
  q(`insert into auth.users (email, email_confirmed_at) values ('${email}', ${confirmed ? 'now()' : 'null'}) returning id`);
/** Run a restore file with psql -f, as documented. Returns the error, or ''. */
function load(sql: string, env = ENV): string {
  const file = join(work, 'restore.sql');
  writeFileSync(file, sql);
  return psql(['-f', file], undefined, env).err;
}

const at = '2026-12-20T05:00:00+00:00';
const URDU = 'فیس ہے — “عدالت”';
/** One chamber: Sana (senior), Bilal (junior) and Zoya (clerk). */
function backup() {
  const [ch, sana, bilal, zoya] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const member = (user_id: string, name: string, role: string) => ({ chamber_id: ch, user_id, role, name, email: `${name}@example.pk`, joined_at: at });
  const doc = {
    format: 'wakeel-pro-backup',
    takenAt: '2026-12-20T22:30:00.000Z',
    tables: {
      chambers: [{ id: ch, name: "Sana's chamber", created_by: sana, created_at: at, plan: 'chamber', paid_until: null }],
      members: [member(sana, 'sana', 'senior'), member(bilal, 'bilal', 'junior'), member(zoya, 'zoya', 'clerk')],
      invites: [],
      chamber_data: [{ chamber_id: ch, data: { cases: [{ id: 'k1', title: `Client's brother ${URDU}`, assignedTo: bilal }, { id: 'k2', assignedTo: zoya }] }, version: 7, updated_at: at, updated_by: sana }],
      chamber_billing: [{ chamber_id: ch, data: { fees: [{ id: 'f1', by: bilal }] }, version: 3, updated_at: at, updated_by: sana }],
      chamber_activity: [{ id: 1, chamber_id: ch, at, user_id: sana, user_name: 'Sana', role: 'senior', kind: 'data', lines: [] }],
      status_links: [],
      user_private: [{ user_id: bilal, data: { bookmarks: ['old'] }, updated_at: at }],
      user_private_data: [{ user_id: bilal, chamber_id: ch, data: { docs: [{ id: 'd1', storagePath: `users/${bilal}/d1-Plaint.pdf` }] }, updated_at: at }],
      billing_settings: [{ id: 1, prices: { solo: 1500 }, pay_to: 'HBL 1234', terms: { 1: 0 }, updated_at: at, updated_by: null }],
      payments: [{ id: 1, chamber_id: ch, user_id: bilal, plan: 'chamber', months: 1, amount_pkr: 4000, method: 'bank', reference: 'TX-0001', status: 'pending', note: '', created_at: at, decided_at: null, decided_by: null }],
      app_admins: [],
      ai_credits: [{ user_id: bilal, monthly_allowance: 50, balance: 10, period_start: at, bonus: 200 }],
      library_submissions: [{ id: randomUUID(), user_id: bilal, kind: 'statute', title: 'The Punjab Example Act', issuer: '', year: 1997, basis: 'government', source_url: '', note: '', file_path: 'x/y.pdf', file_bytes: 9, sha256: 'a'.repeat(64), title_key: 'statute:the punjab example act', status: 'pending', review_note: '', credits: 0, created_at: at, reviewed_at: null, reviewed_by: null }],
    },
  };
  return { doc, ch, sana, bilal, zoya };
}
const members = () => q(`select string_agg(name || case when user_id = (select id from auth.users u where u.email = m.email) then '' else '?' end, ' ' order by name) from public.members m`);
const assigned = (ch: string) => q(`select string_agg(c ->> 'assignedTo', ' ' order by c ->> 'id') from public.chamber_data, jsonb_array_elements(data -> 'cases') c where chamber_id = '${ch}'`);

describe.skipIf(!BIN)('the restore files on a throwaway database', { timeout: 60_000 }, () => {
  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), 'wakeel-restore-'));
    const pg = join(work, 'pg');
    mkdirSync(pg);
    spawnSync(join(BIN, 'initdb'), ['-D', pg, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-locale'], { env: ENV });
    const up = spawnSync(join(BIN, 'pg_ctl'), ['-D', pg, '-o', `-p ${PORT} -c listen_addresses=localhost -c fsync=off -c shared_buffers=32MB`, '-l', join(work, 'pg.log'), '-w', 'start'], { env: ENV, stdio: 'ignore' });
    if (up.status !== 0) throw new Error('Postgres did not start');
    spawnSync(join(BIN, 'createdb'), [...server, 'setup'], { env: ENV });
    db = 'setup';
    q('alter database setup set search_path = "$user", public, extensions');
    q(readFileSync('scripts/backup/drill/supabase-stubs.sql', 'utf8'));
    for (const f of ORDER) {
      const file = join(work, 'cur.sql');
      writeFileSync(file, readFileSync(`supabase/${f}.sql`, 'utf8').replace(/^create extension if not exists (pg_net|pg_cron).*$/gim, ''));
      const { err } = psql(['-1', '-f', file]);
      if (err) throw new Error(`${f}: ${err}`);
    }
  }, 120_000);

  afterAll(() => {
    if (!work) return;
    spawnSync(join(BIN, 'pg_ctl'), ['-D', join(work, 'pg'), '-m', 'immediate', '-w', 'stop'], { env: ENV, stdio: 'ignore' });
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  function newProject(name: string) {
    const r = spawnSync(join(BIN, 'createdb'), [...server, '-T', 'setup', name], { env: ENV, encoding: 'utf8' });
    if (r.stderr) throw new Error(r.stderr);
    db = name;
    q(`alter database ${name} set search_path = "$user", public, extensions`);
  }
  let n = 0;
  beforeEach(() => newProject(`t${++n}`));

  it('everything goes in: the prices set-up filled in, and the column Postgres works out itself', () => {
    const b = backup();
    const [s, j] = ['sana', 'bilal', 'zoya'].map((x) => signUp(`${x}@example.pk`));
    expect(load(restoreSql(b.doc))).toBe('');
    expect(members()).toBe('bilal sana zoya');
    expect(assigned(b.ch).split(' ')[0]).toBe(j);
    expect(q(`select pay_to || (prices ->> 'solo') from public.billing_settings`)).toBe('HBL 12341500');
    expect(q(`select title_key || (user_id = '${j}') from public.library_submissions`)).toBe('statute:the punjab example acttrue');
    expect(q(`select created_by = '${s}' from public.chambers`)).toBe('t');
    expect(Number(as(s, `select public.save_chamber_patch('${b.ch}', 'data', '{}'::jsonb, 7)`))).toBe(8);
  });

  it('an empty table with such a column does not stop it either', () => {
    const b = backup();
    b.doc.tables.library_submissions = [];
    expect(load(restoreSql(b.doc))).toBe('');
    expect(q('select count(*) from public.chambers')).toBe('1');
  });

  it('an operator can list and approve payments on a project built from the documented files', () => {
    const b = backup();
    ['sana', 'bilal', 'zoya'].forEach((x) => signUp(`${x}@example.pk`));
    expect(load(restoreSql(b.doc))).toBe('');
    const admin = signUp('op@example.pk');
    q(`insert into public.app_admins (user_id) values ('${admin}')`);
    expect(JSON.parse(as(admin, `select public.admin_payments('all')`))).toMatchObject([{ reference: 'TX-0001', payer: 'bilal' }]);
    as(admin, 'select public.admin_decide_payment(1, true)');
    expect(q(`select paid_until > now() from public.chambers where id = '${b.ch}'`)).toBe('t');
  });

  it('Urdu goes in whole from a Windows console', () => {
    const b = backup();
    const windows = { ...ENV, PGCLIENTENCODING: 'WIN1252' };
    expect(load(restoreSql(b.doc), windows)).toBe('');
    const title = () => q(`select data #>> '{cases,0,title}' from public.chamber_data`);
    expect(title()).toBe(`Client's brother ${URDU}`);
    b.doc.tables.chamber_data[0].data.cases[0].title += ' پھر';
    expect(load(chamberSql(b.doc, b.ch), windows)).toBe('');
    expect(title()).toBe(`Client's brother ${URDU} پھر`);
  });

  it('run again, it adds only the people who signed up since, and leaves the rest of the live data alone', () => {
    const b = backup();
    const [s, z] = [signUp('sana@example.pk'), signUp('zoya@example.pk')];
    const people = join(work, `people-${db}.csv`);
    expect(load(restoreSql(b.doc, people))).toBe('');
    expect(members()).toBe('sana zoya');
    expect(assigned(b.ch)).toBe(`${b.bilal} ${z}`);
    expect(readFileSync(people, 'utf8').trim().split(/\s+/).sort()).toEqual([`${b.sana},${s}`, `${b.zoya},${z}`].sort());

    // Life goes on: the senior removes the clerk and adds a case; the nightly restore point is taken.
    as(s, `delete from public.members where chamber_id = '${b.ch}' and user_id = '${z}'`);
    q(`update public.chamber_data set data = jsonb_set(data, '{cases,2}', '{"id":"k3","title":"new"}') where chamber_id = '${b.ch}'; select public.take_backups(null, 'nightly')`);
    // Bilal comes back, bookmarks something and asks the assistant before the file is run again.
    const j = signUp('BILAL@example.pk');
    as(j, `insert into public.user_private (user_id, data) values ('${j}', '{"bookmarks":["new"]}')`);
    q(`insert into public.ai_credits (user_id, balance) values ('${j}', 5)`);

    expect(load(restoreSql(b.doc, people))).toBe('');
    expect(q(`select string_agg(name, ' ' order by name) from public.members`)).toBe('bilal sana');
    expect(assigned(b.ch)).toBe(`${j} ${z}`);
    expect(q(`select version || ' ' || (data #>> '{cases,2,title}') from public.chamber_data`)).toBe('8 new');
    expect(q(`select data #>> '{fees,0,by}' from public.chamber_billing`)).toBe(j);
    expect(q(`select count(*) from public.chamber_backups where data::text like '%${b.bilal}%'`)).toBe('0');
    expect(q(`select bonus from public.ai_credits where user_id = '${j}'`)).toBe('200');
    expect(q(`select data #>> '{bookmarks,0}' from public.user_private where user_id = '${j}'`)).toBe('old');
    expect(q(`select data #>> '{docs,0,storagePath}' from public.user_private_data where user_id = '${j}'`)).toBe(`users/${j}/d1-Plaint.pdf`);
    expect(q('select user_id from public.payments')).toBe(j);
    expect(q('select count(*) from public.library_submissions')).toBe('1');
    expect(q('select count(*) from public.chamber_activity')).toBe('1');

    // A third run with nobody new changes nothing.
    const before = q('select md5(string_agg(d::text, $$ $$)) from public.chamber_data d') + q('select md5(string_agg(p::text, $$ $$)) from public.user_private p');
    expect(load(restoreSql(b.doc, people))).toBe('');
    expect(q('select md5(string_agg(d::text, $$ $$)) from public.chamber_data d') + q('select md5(string_agg(p::text, $$ $$)) from public.user_private p')).toBe(before);

    // His private file goes to the folder his record now points at.
    const out = join(work, `out-${db}`);
    mkdirSync(join(out, 'files', 'users', b.bilal), { recursive: true });
    writeFileSync(join(out, 'files', 'users', b.bilal, 'd1-Plaint.pdf'), 'plaint');
    expect(renamePrivate(out, readFileSync(people, 'utf8'))).toEqual({ renamed: 1, waiting: 0 });
    expect(existsSync(join(out, 'files', q('select data #>> $${docs,0,storagePath}$$ from public.user_private_data')))).toBe(true);
  });

  it('works when nobody has signed up yet, and when people did and already started', () => {
    const b = backup();
    expect(load(restoreSql(b.doc))).toBe('');
    expect(q('select count(*) from public.members')).toBe('0');
    signUp('sana@example.pk');
    signUp('bilal@example.pk');
    expect(load(restoreSql(b.doc))).toBe('');
    expect(members()).toBe('bilal sana');

    newProject('early'); // where Bilal made a chamber of his own before the restore
    const j = signUp('bilal@example.pk');
    const own = as(j, `select public.create_chamber('Mine', 'Bilal', 'solo')`);
    q(`insert into public.chamber_activity (chamber_id, user_id, user_name) values ('${own}', '${j}', 'early')`);
    as(j, `insert into public.user_private (user_id, data) values ('${j}', '{}')`);
    expect(load(restoreSql(b.doc))).toBe('');
    expect(q(`select string_agg(c.name, ', ' order by c.name) from public.members m join public.chambers c on c.id = m.chamber_id where m.user_id = '${j}'`)).toBe("Mine, Sana's chamber");
    expect(q(`select string_agg(user_name, ' ' order by id) from public.chamber_activity`)).toBe('Sana early');
  });

  it('gives nothing to an account whose email is not confirmed', () => {
    const b = backup();
    signUp('sana@example.pk', false);
    expect(load(restoreSql(b.doc))).toBe('');
    expect(q('select count(*) from public.members')).toBe('0');
  });

  it('refuses another backup, a database that already has these chambers, and one with a setup file missing', () => {
    const b = backup();
    signUp('sana@example.pk');
    expect(load(restoreSql(b.doc))).toBe('');
    expect(load(restoreSql({ ...b.doc, takenAt: '2026-12-21T22:30:00.000Z' }))).toMatch(/restored from the backup taken 2026-12-20/);
    q('drop schema wakeel_restore cascade');
    expect(load(restoreSql(b.doc))).toMatch(/already in this database/);
    expect(q('select count(*) from public.members')).toBe('1');
    q('delete from public.chambers; alter table public.payments drop column note');
    expect(load(restoreSql(b.doc))).toMatch(/payments has no column note here/);
    expect(q('select count(*) from public.chambers')).toBe('0');
  });

  it('puts one chamber back, apostrophes and all, and keeps what it had as a restore point', () => {
    const b = backup();
    const other = randomUUID();
    b.doc.tables.chambers.push({ ...b.doc.tables.chambers[0], id: other, name: 'Other' });
    b.doc.tables.chamber_data.push({ ...b.doc.tables.chamber_data[0], chamber_id: other });
    const [s, j] = [signUp('sana@example.pk'), signUp('bilal@example.pk')];
    expect(load(restoreSql(b.doc))).toBe('');
    q(`update public.chamber_data set data = '{"cases":[]}'; update public.chamber_billing set data = '{}'`);
    expect(load(chamberSql(b.doc, b.ch))).toBe('');
    expect(q(`select version || ' ' || (data #>> '{cases,0,title}') from public.chamber_data where chamber_id = '${b.ch}'`)).toBe(`8 Client's brother ${URDU}`);
    expect(assigned(b.ch).split(' ')[0]).toBe(j);
    expect(q(`select version || ' ' || (data #>> '{fees,0,by}') from public.chamber_billing where chamber_id = '${b.ch}'`)).toBe(`4 ${j}`);
    expect(q(`select data from public.chamber_data where chamber_id = '${other}'`)).toBe('{"cases": []}');
    expect(q(`select count(*) from public.chamber_backups where chamber_id = '${b.ch}' and reason = 'before-restore' and data = '{"cases":[]}'`)).toBe('1');
    expect(s).not.toBe(b.sana);
  });
});
