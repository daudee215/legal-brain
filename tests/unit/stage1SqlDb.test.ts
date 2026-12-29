// @vitest-environment node
/**
 * supabase/stage1-2026-12.sql on a real, throwaway Postgres: every setup file is run in the documented order, then
 * the rules are tried as signed-in people. Nothing live is touched. Skipped unless PG_BIN names a Postgres "bin"
 * folder:
 *   PG_BIN="C:/Program Files/PostgreSQL/18/bin" npx vitest run tests/unit/stage1SqlDb.test.ts --maxWorkers=2
 * PG_PORT (default 54331) and SQL_DIR (another copy of supabase/ to check) are optional.
 */
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { restoreSql } from '../../scripts/backup/restore-sql.mjs';

const BIN = process.env.PG_BIN ?? '';
const PORT = process.env.PG_PORT ?? '54331';
const SQL_DIR = process.env.SQL_DIR ?? 'supabase';
const ENV = { ...process.env, PGCLIENTENCODING: 'UTF8', PGOPTIONS: '-c client_min_messages=error' };
const drill = readFileSync('scripts/backup/drill/restore-drill.sh', 'utf8');
const ORDER = /FILES="([^"]+)"/.exec(drill)![1].split(/\s+/).filter((f) => f && f !== 'stage1-2026-12' && f !== 'referrals');

let work = '';
const psqlArgs = (db: string) => ['-h', 'localhost', '-p', PORT, '-U', 'postgres', '-d', db, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'];
function psql(db: string, input: string) {
  const r = spawnSync(join(BIN, 'psql'), psqlArgs(db), { input, env: ENV, encoding: 'utf8' });
  return { out: r.stdout.replace(/\r/g, '').trim(), err: r.stderr.trim() };
}
/** Run a setup file the way the restore drill does. Returns the error, or ''. */
function runFile(db: string, name: string): string {
  const src = join(SQL_DIR, `${name}.sql`);
  const file = join(work, 'cur.sql');
  if (!existsSync(src)) copyFileSync(`supabase/${name}.sql`, file);
  else writeFileSync(file, readFileSync(src, 'utf8').replace(/^create extension if not exists (pg_net|pg_cron).*$/gim, ''));
  return spawnSync(join(BIN, 'psql'), [...psqlArgs(db), '-1', '-f', file], { env: ENV, encoding: 'utf8' }).stderr.trim();
}

/** As the database owner. Throws on an error. */
function q(sql: string, db = 'live'): string {
  const r = psql(db, sql);
  if (r.err) throw new Error(r.err);
  return r.out;
}
const asPerson = (uid: string, aal: string) =>
  `do $$ begin perform set_config('request.jwt.claim.sub', '${uid}', false); perform set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated","aal":"${aal}"}', false); end $$; set role authenticated;\n`;
/** As a signed-in person. aal1 = password only, aal2 = the two-step code was entered too. */
function as(uid: string, sql: string, aal: 'aal1' | 'aal2' = 'aal1', db = 'live') {
  return psql(db, asPerson(uid, aal) + sql);
}
const ok = (r: { out: string; err: string }) => {
  if (r.err) throw new Error(r.err);
  return r.out;
};

let n = 0;
function person(o: { twoStep?: boolean; admin?: boolean } = {}, db = 'live'): string {
  const id = q(`insert into auth.users (email) values ('p${++n}@example.pk') returning id`, db);
  if (o.twoStep) q(`insert into auth.mfa_factors (user_id, status, factor_type) values ('${id}', 'verified', 'totp')`, db);
  if (o.admin) q(`insert into public.app_admins (user_id) values ('${id}')`, db);
  return id;
}
function chamber(senior: string, name = 'Chamber', plan = 'chamber', db = 'live'): string {
  return ok(as(senior, `select public.create_chamber('${name}', 'Senior ${name}', '${plan}')`, 'aal2', db));
}
const join_ = (ch: string, uid: string, role: string) =>
  q(`insert into public.members (chamber_id, user_id, role, name, email) values ('${ch}', '${uid}', '${role}', '${role}', '${uid}@example.pk')`);
const setData = (ch: string, data: unknown) => q(`update public.chamber_data set data = $j$${JSON.stringify(data)}$j$ where chamber_id = '${ch}'`);
const paidDays = (ch: string, db = 'live') =>
  Number(q(`select coalesce(round(extract(epoch from paid_until - now()) / 86400), 0) from public.chambers where id = '${ch}'`, db));
const pay = (senior: string, ch: string, ref: string, o: { plan?: string; months?: number; method?: string; db?: string } = {}) =>
  as(senior, `select public.submit_payment('${ch}', '${o.plan ?? 'solo'}', ${o.months ?? 1}, '${o.method ?? 'easypaisa'}', '${ref}')`, 'aal1', o.db);
const decide = (admin: string, id: string, approve = true, db = 'live') => as(admin, `select public.admin_decide_payment(${id}, ${approve})`, 'aal1', db);

function build(db: string, files: string[]) {
  spawnSync(join(BIN, 'createdb'), ['-h', 'localhost', '-p', PORT, '-U', 'postgres', db], { env: ENV });
  q(`alter database ${db} set search_path = "$user", public, extensions`, db);
  q(readFileSync('scripts/backup/drill/supabase-stubs.sql', 'utf8'), db);
  q(
    `-- As on a Supabase project: new tables and functions are open to the API roles unless a file says otherwise.
     alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
     alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
     grant all on storage.objects to authenticated;
     create table net.sent (id bigserial, body jsonb);
     create or replace function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000)
       returns bigint language sql as $$ insert into net.sent (body) values (body) returning id $$;`,
    db,
  );
  for (const f of files) {
    const err = runFile(db, f);
    if (err) throw new Error(`${f}: ${err}`);
  }
  q(`update public.billing_settings set prices = '{"solo":1500,"chamber":4000,"firm":12000}', terms = '{"1":0,"12":0}'`, db);
}

describe.skipIf(!BIN)('stage 1 SQL on a throwaway database', { timeout: 30_000 }, () => {
  beforeAll(() => {
    work = mkdtempSync(join(tmpdir(), 'wakeel-stage1-'));
    const pg = join(work, 'pg');
    mkdirSync(pg);
    spawnSync(join(BIN, 'initdb'), ['-D', pg, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-locale'], { env: ENV });
    const up = spawnSync(join(BIN, 'pg_ctl'), ['-D', pg, '-o', `-p ${PORT} -c listen_addresses=localhost -c fsync=off -c shared_buffers=32MB`, '-l', join(work, 'pg.log'), '-w', 'start'], {
      env: ENV,
      stdio: 'ignore',
    });
    if (up.status !== 0) throw new Error('Postgres did not start');
    build('live', [...ORDER, 'stage1-2026-12']);
    // The same with referrals switched on, before payments.sql as its header asks.
    build('referred', ORDER.flatMap((f) => (f === 'payments' ? ['referrals', f] : [f])).concat('stage1-2026-12'));
  }, 120_000);

  afterAll(() => {
    if (!work) return;
    spawnSync(join(BIN, 'pg_ctl'), ['-D', join(work, 'pg'), '-m', 'immediate', '-w', 'stop'], { env: ENV, stdio: 'ignore' });
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  describe('two-step sign-in', () => {
    it('covers stored files, and changes nothing for people without it', () => {
      const [a, b] = [person({ twoStep: true }), person()];
      for (const u of [a, b]) q(`insert into storage.objects (bucket_id, name) values ('chamber-files', 'users/${u}/d1.pdf')`);
      const files = 'select count(*) from storage.objects';
      expect(ok(as(a, files))).toBe('0');
      expect(ok(as(a, files, 'aal2'))).toBe('1');
      expect(ok(as(b, files))).toBe('1');
      const add = (u: string) => `insert into storage.objects (bucket_id, name) values ('chamber-files', 'users/${u}/d2.pdf')`;
      expect(as(a, add(a)).err).toMatch(/row-level security/);
      expect(as(a, add(a), 'aal2').err).toBe('');
      expect(as(b, add(b)).err).toBe('');
    });

    it('is asked for before the account can be deleted', () => {
      const a = person({ twoStep: true });
      const ch = chamber(a, 'Kept', 'solo');
      expect(as(a, 'select * from public.account_deletion_plan()').err).toMatch(/two-step sign-in code first/);
      expect(as(a, `select public.delete_my_account('DELETE')`).err).toMatch(/two-step sign-in code first/);
      expect(q(`select count(*) from public.chambers where id = '${ch}'`)).toBe('1');
      expect(ok(as(a, 'select action from public.account_deletion_plan()', 'aal2'))).toBe('delete');
      ok(as(a, `select public.delete_my_account('DELETE')`, 'aal2'));
      expect(q(`select count(*) from public.chambers where id = '${ch}'`)).toBe('0');
    });

    it('is asked of operators too, and before a phone is added for reminders', () => {
      const a = person({ twoStep: true, admin: true });
      expect(ok(as(a, 'select public.is_app_admin()'))).toBe('f');
      expect(ok(as(a, 'select public.is_app_admin()', 'aal2'))).toBe('t');
      expect(ok(as(person({ admin: true }), 'select public.is_app_admin()'))).toBe('t');
      const reg = `select public.push_register('https://fcm.googleapis.com/x${a}', '${'k'.repeat(87)}', '${'a'.repeat(22)}')`;
      expect(as(a, reg).err).toMatch(/two-step sign-in code first/);
      expect(as(a, reg, 'aal2').err).toBe('');
    });
  });

  it('an account is not deleted while its private files are still stored', () => {
    const a = person();
    q(`insert into storage.objects (bucket_id, name) values ('chamber-files', 'users/${a}/d1.pdf'), ('library-uploads', '${a}/act.pdf')`);
    expect(as(a, `select public.delete_my_account('DELETE')`).err).toMatch(/private files still stored/);
    expect(q(`select count(*) from auth.users where id = '${a}'`)).toBe('1');
    q(`delete from storage.objects where name = 'users/${a}/d1.pdf'`);
    ok(as(a, `select public.delete_my_account('DELETE')`));
    expect(q(`select count(*) from auth.users where id = '${a}'`)).toBe('0');
  });

  it('only its last member can delete a chamber, once its files are gone, and private items of former members stay', () => {
    const [s, other, former] = [person({ twoStep: true }), person(), person()];
    const ch = chamber(s, 'Leaving');
    join_(ch, other, 'junior');
    q(`insert into public.user_private_data (user_id, chamber_id, data) values ('${former}', '${ch}', '{"cases":[]}')`);
    q(`insert into storage.objects (bucket_id, name) values ('chamber-files', '${ch}/d1.pdf')`);
    const del = (u: string, aal: 'aal1' | 'aal2' = 'aal2', word = 'DELETE') => as(u, `select public.delete_my_chamber('${ch}', '${word}')`, aal);
    expect(del(s, 'aal1').err).toMatch(/two-step sign-in code first/);
    expect(del(s, 'aal2', 'yes').err).toMatch(/confirmation missing/);
    expect(del(former).err).toMatch(/not a member/);
    expect(del(s).err).toMatch(/other members are still in/);
    q(`delete from public.members where chamber_id = '${ch}' and user_id = '${other}'`);
    expect(del(s).err).toMatch(/chamber files still stored/);
    q(`delete from storage.objects where name = '${ch}/d1.pdf'`);
    ok(del(s));
    expect(q(`select count(*) from public.chambers where id = '${ch}'`)).toBe('0');
    expect(q(`select count(*) from public.user_private_data where user_id = '${former}'`)).toBe('1');
    q(`delete from auth.users where id = '${former}'`);
    expect(q(`select count(*) from public.user_private_data where user_id = '${former}'`)).toBe('0');
  });

  it('the operator page counts every stored file', () => {
    const admin = person({ admin: true });
    const before = JSON.parse(ok(as(admin, 'select public.admin_overview()')));
    q(`insert into storage.objects (bucket_id, name, metadata) values
        ('chamber-files', 'users/${admin}/book.pdf', '{"size":1000}'), ('library-uploads', '${admin}/act.pdf', '{"size":500}')`);
    const after = JSON.parse(ok(as(admin, 'select public.admin_overview()')));
    expect(after.storedBytes - before.storedBytes).toBe(1500);
    expect(after.storedFiles - before.storedFiles).toBe(2);
  });

  describe('payments', () => {
    it('a transaction ID is accepted once, however it is typed and whatever the method', () => {
      const [s1, s2] = [person(), person()];
      const [c1, c2] = [chamber(s1, 'One', 'solo'), chamber(s2, 'Two', 'solo')];
      ok(pay(s1, c1, '012345678901'));
      for (const [ref, method] of [['012345678901', 'other'], ['0123 4567-8901', 'easypaisa'], ['0123\u200b45678901', 'bank'], ['۰۱۲۳۴۵۶۷۸۹۰۱', 'jazzcash'], ['٠١٢٣٤٥٦٧٨٩٠١', 'other']])
        expect(pay(s2, c2, ref, { method }).err, ref).toMatch(/already been used/);
      expect(pay(s2, c2, '- - - -').err).toMatch(/type the transaction ID/);
      expect(pay(s2, c2, 'ab12').err).toBe('');
      expect(pay(s2, c2, 'AB-12').err).toMatch(/already been used/);
      expect(pay(s2, c2, '۹۹۹۹۸۸').err).toBe('');
      // Only the 60 characters that are kept count: an ID after them would be stored without its digits.
      expect(pay(s2, c2, `${'-'.repeat(60)}445566`).err).toMatch(/type the transaction ID/);
    });

    it('a plan with fewer places than the chamber has members is refused', () => {
      const s = person();
      const ch = chamber(s, 'Two of us');
      join_(ch, person(), 'clerk');
      expect(pay(s, ch, 'SMALL-1').err).toMatch(/fewer places than your chamber has members/);
      expect(pay(s, ch, 'SMALL-1', { plan: 'chamber' }).err).toBe('');
    });

    it('a rejected claim frees the ID, and the operator sees it was used before', () => {
      const [s, admin] = [person(), person({ admin: true })];
      const ch = chamber(s, 'Again', 'solo');
      const first = ok(pay(s, ch, 'FT-778899'));
      ok(decide(admin, first, false));
      const second = ok(pay(s, ch, 'TID FT778899'));
      const row = JSON.parse(ok(as(admin, `select public.admin_payments('pending')`))).find((p: { id: number }) => p.id === Number(second));
      expect(row.usedBefore).toHaveLength(1);
      expect(row.usedBefore[0]).toMatchObject({ id: Number(first), chamber: 'Again', reference: 'FT-778899', status: 'rejected' });
    });

    it('the record stays, with its ID still used, when the only member deletes the account', () => {
      const [s, s2, admin] = [person(), person(), person({ admin: true })];
      const ch = chamber(s, 'Closing', 'solo');
      const paid = ok(pay(s, ch, 'KEEP-1001', { months: 12 }));
      ok(decide(admin, paid));
      const waiting = ok(pay(s, ch, 'KEEP-1002'));
      ok(as(s, `select public.delete_my_account('DELETE')`));
      const rows = JSON.parse(ok(as(admin, `select public.admin_payments('all')`)));
      const row = rows.find((p: { id: number }) => p.id === Number(paid));
      expect(row).toMatchObject({ chamber: 'Closing', chamberGone: true, payer: 'Senior Closing', amount: 18000, status: 'approved' });
      expect(row.email).toMatch(/@example\.pk$/);
      expect(pay(s2, chamber(s2, 'New', 'solo'), 'KEEP-1001').err).toMatch(/already been used/);
      expect(decide(admin, waiting).err).toMatch(/has been deleted/);
      expect(decide(admin, waiting, false).err).toBe('');
    });

    it('approving works without referrals.sql, and a refund takes back exactly what it gave', () => {
      const [s, admin] = [person(), person({ admin: true })];
      const ch = chamber(s, 'Refund', 'solo');
      const first = ok(pay(s, ch, 'RF-0001', { months: 12 }));
      ok(decide(admin, first));
      const days = paidDays(ch);
      const second = ok(pay(s, ch, 'RF-0002', { plan: 'firm' }));
      ok(decide(admin, second));
      expect(paidDays(ch)).toBeGreaterThan(days + 27);
      expect(as(s, `select public.admin_refund_payment(${second})`).err).toMatch(/operators only/);
      const r = JSON.parse(ok(as(admin, `select public.admin_refund_payment(${second}, 'Sent back')`)));
      expect(r).toMatchObject({ plan: 'solo', planBefore: 'solo' });
      expect(paidDays(ch)).toBe(days);
      expect(q(`select status || '/' || note from public.payments where id = ${second}`)).toBe('refunded/Sent back');
      expect(as(admin, `select public.admin_refund_payment(${second})`).err).toMatch(/only an approved payment/);
      expect(pay(s, ch, 'RF-0002').err).toMatch(/already been used/);
    });

    it('a refund after the paid time ran out takes nothing from a later payment', () => {
      const [s, admin] = [person(), person({ admin: true })];
      const ch = chamber(s, 'Later', 'solo');
      const old = ok(pay(s, ch, 'LT-0001'));
      ok(decide(admin, old));
      q(`update public.payments set paid_from = now() - interval '60 days', paid_to = now() - interval '30 days' where id = ${old};
         update public.chambers set paid_until = now() - interval '30 days' where id = '${ch}'`);
      ok(decide(admin, ok(pay(s, ch, 'LT-0002'))));
      const days = paidDays(ch);
      ok(as(admin, `select public.admin_refund_payment(${old})`));
      expect(paidDays(ch)).toBe(days);
    });

    it('a refund leaves the time and the plan that later payments paid for', () => {
      const [s, admin] = [person(), person({ admin: true })];
      const ch = chamber(s, 'Stacked', 'solo');
      const ids = ['ST-0001', 'ST-0002', 'ST-0003'].map((ref) => {
        const id = ok(pay(s, ch, ref, { plan: 'firm' }));
        ok(decide(admin, id));
        return id;
      });
      // Half way through the first one.
      q(`update public.payments set paid_from = paid_from - interval '15 days', paid_to = paid_to - interval '15 days' where chamber_id = '${ch}';
         update public.chambers set paid_until = paid_until - interval '15 days' where id = '${ch}'`);
      const length = (id: string) => Number(q(`select round(extract(epoch from paid_to - paid_from) / 86400) from public.payments where id = ${id}`));
      const [, two, three] = ids.map(length);
      expect(JSON.parse(ok(as(admin, `select public.admin_refund_payment(${ids[0]})`))).plan).toBe('firm');
      expect(paidDays(ch)).toBe(two + three);
      ok(as(admin, `select public.admin_refund_payment(${ids[1]})`));
      expect(paidDays(ch)).toBe(three);
    });

    it('refunding every payment, oldest first, brings back the plan from before all of them', () => {
      const [s, admin] = [person(), person({ admin: true })];
      const ch = chamber(s, 'All back', 'solo');
      const ids = [['AB-1001', 'firm'], ['AB-1002', 'chamber']].map(([ref, plan]) => {
        const id = ok(pay(s, ch, ref, { plan }));
        ok(decide(admin, id));
        return id;
      });
      const refund = (id: string) => JSON.parse(ok(as(admin, `select public.admin_refund_payment(${id})`))).plan;
      expect(refund(ids[0])).toBe('chamber'); // the payment that is kept is for this plan
      expect(refund(ids[1])).toBe('solo');
    });

    it('a refund keeps the bigger plan when the team no longer fits the old one', () => {
      const [s, admin] = [person(), person({ admin: true })];
      const ch = chamber(s, 'Grown', 'solo');
      const id = ok(pay(s, ch, 'GR-0001', { plan: 'firm' }));
      ok(decide(admin, id));
      join_(ch, person(), 'junior');
      expect(JSON.parse(ok(as(admin, `select public.admin_refund_payment(${id})`)))).toMatchObject({ plan: 'firm', planBefore: 'solo' });
      expect(paidDays(ch)).toBeLessThanOrEqual(0);
    });

    it('with referrals on, the refund also takes back the free days', () => {
      const db = 'referred';
      const [s1, s2, admin] = [person({}, db), person({}, db), person({ admin: true }, db)];
      const [c1, c2] = [chamber(s1, 'Bringer', 'solo', db), chamber(s2, 'Brought', 'solo', db)];
      ok(decide(admin, ok(pay(s1, c1, 'BR-0001', { db })), true, db));
      const code = JSON.parse(ok(as(s1, `select public.my_referrals('${c1}')`, 'aal1', db))).code;
      expect(ok(as(s2, `select public.claim_referral('${c2}', '${code}')`, 'aal1', db))).toBe('t');
      const days = paidDays(c1, db);
      const id = ok(pay(s2, c2, 'BR-0002', { db }));
      const row = JSON.parse(ok(as(admin, `select public.admin_payments('pending')`, 'aal1', db)))[0];
      expect(row).toMatchObject({ referrer: 'Bringer', referralDays: 30 });
      ok(decide(admin, id, true, db));
      expect(paidDays(c1, db)).toBe(days + 30);
      const r = JSON.parse(ok(as(admin, `select public.admin_refund_payment(${id})`, 'aal1', db)));
      expect(r.referrerDaysTaken).toBe(30);
      expect(paidDays(c1, db)).toBe(days);
      // The next payment that is kept counts as the first one.
      const kept = ok(pay(s2, c2, 'BR-0003', { db }));
      ok(decide(admin, kept, true, db));
      expect(paidDays(c1, db)).toBe(days + 30);
      // Refunded with a later payment already approved: that one has earned the days, so they stay, once.
      const later = ok(pay(s2, c2, 'BR-0004', { db }));
      ok(decide(admin, later, true, db));
      const refund = (x: string) => JSON.parse(ok(as(admin, `select public.admin_refund_payment(${x})`, 'aal1', db))).referrerDaysTaken;
      expect(refund(kept)).toBe(0);
      expect(paidDays(c1, db)).toBe(days + 30);
      expect(q(`select string_agg(payment_id::text, ',') from public.referral_credits where referred = '${c2}'`, db)).toBe(later);
      expect(refund(later)).toBe(30);
      expect(paidDays(c1, db)).toBe(days);
    });
  });

  it('a backup made before this file still goes back in', () => {
    const [id, user_id] = [randomUUID(), person()];
    const created_at = '2026-12-20T05:00:00Z';
    q(
      restoreSql({
        format: 'wakeel-pro-backup',
        takenAt: created_at,
        tables: {
          chambers: [{ id, name: 'Old', created_by: user_id, created_at, plan: 'solo' }],
          payments: [{ id: 5001, chamber_id: id, user_id, plan: 'solo', months: 1, amount_pkr: 1500, method: 'bank', reference: 'OLD-5001', status: 'approved', note: '', created_at }],
        },
      }),
    );
    const rows = JSON.parse(ok(as(person({ admin: true }), `select public.admin_payments('all')`)));
    expect(rows.find((p: { id: number }) => p.id === 5001)).toMatchObject({ chamber: 'Old', chamberGone: false, status: 'approved' });
  });

  it('a restore brings back what a person kept private in a chamber that is gone, also when they sign up late', () => {
    build('moved', [...ORDER, 'stage1-2026-12']);
    const [id, old, late] = [randomUUID(), randomUUID(), randomUUID()];
    const at = '2026-12-20T05:00:00Z';
    const member = (user_id: string, name: string) => ({ chamber_id: id, user_id, role: 'senior', name, email: `${name}@example.pk`, joined_at: at });
    const mine = (user_id: string) => ({ user_id, chamber_id: randomUUID(), data: { cases: [{ id: 'p' }] }, updated_at: at });
    const sql = restoreSql({
      format: 'wakeel-pro-backup',
      takenAt: at,
      tables: { chambers: [{ id, name: 'Now', created_by: old, created_at: at, plan: 'chamber' }], members: [member(old, 'early'), member(late, 'late')], user_private_data: [mine(old), mine(late)] },
    });
    const owners = () => q(`select string_agg(split_part(u.email, '@', 1), ' ' order by u.email) from public.user_private_data d join auth.users u on u.id = d.user_id`, 'moved');
    const signUp = (name: string) => q(`insert into auth.users (email, email_confirmed_at) values ('${name}@example.pk', now())`, 'moved');
    signUp('early');
    q(sql, 'moved');
    expect(owners()).toBe('early');
    signUp('late');
    q(sql, 'moved');
    expect(owners()).toBe('early late');
  });

  it('a save under way is part of the copy taken before a restore', async () => {
    const [s, clerk] = [person(), person()];
    const ch = chamber(s);
    join_(ch, clerk, 'clerk');
    ok(as(s, `select public.take_backup_now('${ch}')`));
    const point = q(`select id from public.chamber_backups where chamber_id = '${ch}' and kind = 'data' limit 1`);
    const child = spawn(join(BIN, 'psql'), psqlArgs('live'), { env: ENV });
    const done = new Promise((r) => child.on('close', r));
    child.stdin.end(`${asPerson(clerk, 'aal1')} begin; select public.save_chamber_doc('${ch}', 'data', '{"diary":[{"id":"d1","text":"next date 5 Jan"}]}', 1); select pg_sleep(1.5); commit;`);
    await new Promise((r) => setTimeout(r, 700));
    ok(as(s, `select public.restore_backup('${point}')`));
    await done;
    expect(q(`select data #>> '{diary,0,text}' from public.chamber_backups where chamber_id = '${ch}' and kind = 'data' and reason = 'before-restore'`)).toBe('next date 5 Jan');
    expect(q(`select data from public.chamber_data where chamber_id = '${ch}'`)).toBe('{}');
  });

  describe('morning emails', () => {
    const day = (plus: number) => q(`select ((now() at time zone 'Asia/Karachi')::date + ${plus})::text`);
    const kase = (id: string, title: string, nextHearing: string) => ({ id, title, caseNo: id, courtId: 'lhc', status: 'pending', nextHearing });
    const key = (on: boolean) => q(`delete from vault.secrets where name = 'resend_api_key'; ${on ? `insert into vault.secrets (name, secret) values ('resend_api_key', 'test');` : ''} delete from net.sent; delete from public.digest_requests;`);

    it('says so when email is not set up, to the person and to the operator', () => {
      key(false);
      const s = person();
      const ch = chamber(s);
      setData(ch, { cases: [], settings: [{ emailReminders: true }] });
      expect(ok(as(s, 'select public.email_ready()'))).toBe('f');
      expect(ok(as(s, `select public.send_my_digest('${ch}')`))).toBe('no-key');
      q('delete from public.app_errors; select public.send_morning_digests()');
      expect(q(`select message from public.app_errors where page = 'morning emails'`)).toMatch(/email key is not set.*switched on: \d+\./);
      key(true);
      expect(ok(as(s, 'select public.email_ready()'))).toBe('t');
      expect(ok(as(s, `select public.send_my_digest('${ch}')`))).toBe('nothing');
    });

    it("lists a person's own private cases, marked, to that person only, and no case twice", () => {
      key(true);
      const [s, j] = [person(), person()];
      const ch = chamber(s);
      join_(ch, j, 'junior');
      setData(ch, { cases: [kase('a', 'Shared v State', `${day(0)}T10:30:00+05:00`), kase('b', 'Just made private', `${day(1)}T09:00:00+05:00`)] });
      q(`insert into public.user_private_data (user_id, chamber_id, data) values ('${j}', '${ch}', $j$${JSON.stringify({ cases: [kase('b', 'Just made private', `${day(1)}T09:00:00+05:00`), kase('p', 'Private v State', day(1))] })}$j$)`);
      ok(as(j, `select public.send_my_digest('${ch}')`));
      ok(as(s, `select public.send_my_digest('${ch}')`));
      const [junior, senior] = q('select body from net.sent order by id').split('\n').map((l) => JSON.parse(l));
      expect(junior.subject).toBe('1 hearing today, 2 tomorrow');
      expect(junior.html).toMatch(/Private v State[\s\S]*Only you/);
      expect(junior.html).toContain('10:30 AM');
      expect(junior.html.match(/Just made private/g)).toHaveLength(1);
      expect(senior.html).not.toContain('Private v State');
      expect(senior.html).not.toContain('Only you');
      expect(as(s, `select * from public.digest_for('${ch}', '${j}', 'x')`).err).toMatch(/permission denied/);
    });

    it('a hearing time that cannot be read does not stop anyone else’s email', () => {
      q(`update public.chamber_data set data = '{}'`);
      key(true);
      for (const nextHearing of [`${day(0)}Tzz:zz`, `${day(0)}T99:99:00`, `${day(0)}T14:05:00+05:00`]) {
        setData(chamber(person()), { cases: [kase('x', 'Any v State', nextHearing)], settings: [{ emailReminders: true }] });
      }
      expect(q('select public.send_morning_digests()')).toBe('3');
      const sent = q('select body from net.sent').split('\n').map((l) => JSON.parse(l).html as string);
      expect(sent.filter((h) => h.includes('Time not set'))).toHaveLength(2);
      expect(sent.filter((h) => h.includes('2:05 PM'))).toHaveLength(1);
    });
  });

  describe('phone reminders that stop', () => {
    const note = (good: boolean, text = '') => q(`set role service_role; select public.push_run_done(${good}, '${text}')`);
    const errors = () => q(`select message from public.app_errors where page = 'hearing reminders' order by id`).split('\n').filter(Boolean);
    const later = (hours: number) => q(`update public.push_health set first_run = first_run - interval '${hours} hours', last_run = last_run - interval '${hours} hours', last_good = last_good - interval '${hours} hours', told_at = told_at - interval '${hours} hours'`);
    const watch = () => q('select public.push_watch()');
    beforeAll(() => q(`delete from public.app_errors; delete from vault.secrets; delete from net.sent`));

    it('are noticed by the database after two hours, once, and again after six', () => {
      watch(); // Before the new function has ever reported: nothing to compare with.
      expect(errors()).toHaveLength(0);
      note(true);
      later(1);
      note(false, 'push_subscriptions: HTTP 503');
      watch();
      expect(errors()).toHaveLength(0);
      later(1);
      watch();
      watch();
      expect(errors()).toHaveLength(1);
      expect(errors()[0]).toMatch(/^No good run since \d+ \w+ \d\d:\d\d\. Last word: push_subscriptions: HTTP 503$/);
      later(6);
      watch();
      expect(errors()).toHaveLength(2);
      note(true);
      watch();
      expect(errors()).toHaveLength(2);
      later(2.5);
      watch();
      expect(errors()).toHaveLength(3);
    });

    it('are emailed to the operators once email is set up, and shown on the operator page', () => {
      q(`delete from public.app_admins; insert into vault.secrets (name, secret) values ('resend_api_key', 'test')`);
      const admin = person({ admin: true });
      note(true);
      later(3);
      watch();
      const mail = JSON.parse(q('select body from net.sent'));
      expect(mail).toMatchObject({ to: [q(`select email from auth.users where id = '${admin}'`)], subject: 'Hearing reminders have stopped' });
      expect(JSON.parse(ok(as(admin, 'select public.admin_overview()'))).reminders).toMatchObject({ note: '', lastGood: expect.any(String), lastRun: expect.any(String) });
      q(`delete from vault.secrets`);
    });

    it('are for the server alone to report', () => {
      const p = person({ admin: true });
      expect(as(p, `select public.push_run_done(true, '')`).err).toMatch(/permission denied/);
      expect(as(p, 'select public.push_watch()').err).toMatch(/permission denied/);
      expect(as(p, 'select * from public.push_health').err).toMatch(/permission denied/);
      expect(q(`select count(*) || ' ' || max(command) from cron.job where jobname = 'push-watch'`)).toBe('1 select public.push_watch()');
    });
  });

  it('AI credits go up as soon as the plan does, and never down within the month', () => {
    const [s, admin] = [person(), person({ admin: true })];
    const ch = chamber(s, 'Credits', 'solo');
    q(`update public.chambers set created_at = now() - interval '60 days' where id = '${ch}'`);
    const spend = (c: number) => JSON.parse(q(`select public.ai_spend('${s}', ${c})`));
    expect(spend(10)).toMatchObject({ allowance: 30, balance: 20 });
    ok(decide(admin, ok(pay(s, ch, 'AI-0001', { plan: 'firm' }))));
    expect(spend(0)).toMatchObject({ allowance: 80, balance: 70 });
    expect(spend(0)).toMatchObject({ allowance: 80, balance: 70 });
    ok(as(s, `update public.chambers set plan = 'solo' where id = '${ch}'`));
    expect(spend(0)).toMatchObject({ allowance: 80, balance: 70 });
  });

  it('a clerk changes stage, status or result, or clears a date, only with a new hearing', () => {
    const [s, clerk] = [person(), person()];
    const ch = chamber(s);
    join_(ch, clerk, 'clerk');
    const base = { id: 'a', title: 'A v B', status: 'pending', stage: 'Evidence', nextHearing: '2027-01-05', hearings: [{ date: '2026-12-01' }] };
    setData(ch, { cases: [base] });
    const save = (c: Record<string, unknown>, v = 1) => as(clerk, `select public.save_chamber_doc('${ch}', 'data', $j$${JSON.stringify({ cases: [c] })}$j$, ${v})`);
    for (const c of [{ ...base, nextHearing: undefined }, { ...base, nextHearing: '' }, { ...base, nextHearing: 'soon' }, { ...base, status: 'disposed' }, { ...base, stage: 'Arguments' }, { ...base, result: 'Won' }]) expect(save(c).err).toMatch(/may not change "cases"/);
    expect(save({ ...base, remindedFor: '2027-01-05' }).out).toBe('2');
    expect(save({ ...base, status: 'adjourned', nextHearing: '2027-02-05', hearings: [...base.hearings, { date: '2027-01-05' }] }, 2).out).toBe('3');
    // "Save the dates" on the Cause list page: a clerk moves the date alone (saveCauseListHits with 'date').
    expect(save({ ...base, status: 'adjourned', nextHearing: '2027-02-08T09:00:00+05:00', hearings: [...base.hearings, { date: '2027-01-05' }] }, 3).out).toBe('4');
  });

  it("juniors are given only their own client links; a senior can count and end one person's", () => {
    const [s, j] = [person(), person()];
    const ch = chamber(s);
    join_(ch, j, 'junior');
    setData(ch, { cases: [{ id: 'a', title: 'A v B' }] });
    const make = (u: string) => ok(as(u, `select public.create_status_link('${ch}', 'a', 90, false, '')`));
    const [bySenior, byJunior] = [make(s), make(j)];
    const list = (u: string) => ok(as(u, `select token from public.list_status_links('${ch}', 'a')`)).split('\n').sort();
    expect(list(j)).toEqual([byJunior]);
    expect(list(s)).toEqual([bySenior, byJunior].sort());
    const count = (u: string, end = false) => as(u, `select public.member_status_links('${ch}', '${j}', ${end})`);
    expect(count(j).err).toMatch(/only the senior/);
    ok(as(s, `delete from public.members where chamber_id = '${ch}' and user_id = '${j}'`));
    expect(count(s).out).toBe('1');
    expect(count(s, true).out).toBe('1');
    expect(count(s).out).toBe('0');
    expect(q(`select public.get_case_status('${byJunior}') is null and public.get_case_status('${bySenior}') is not null`)).toBe('t');
  });

  it('an earlier file run again by mistake changes nothing; the last ones may be run again', () => {
    const shape = () => q(`select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid::regprocedure::text)) from pg_proc p where pronamespace = 'public'::regnamespace and prokind = 'f'`)
      + q(`select has_column_privilege('authenticated', 'public.chambers', 'paid_until', 'UPDATE')`);
    const before = shape();
    for (const f of ['schema', 'role-guard', 'reminders', 'safety', 'status-links', 'admin', 'ai', 'payments', 'hardening-2026-12b']) {
      expect(runFile('live', f), f).toMatch(/Not run:/);
      // The way a person would run it by hand: one failed line must stop the rest.
      const loose = spawnSync(join(BIN, 'psql'), ['-h', 'localhost', '-p', PORT, '-U', 'postgres', '-d', 'live', '-X', '-q', '-f', join(SQL_DIR, `${f}.sql`)], { env: ENV, encoding: 'utf8' });
      expect(loose.stderr, f).toMatch(/Not run:/);
      expect(shape(), f).toBe(before);
    }
    for (const f of ['hardening-2026-12', 'push', 'stage1-2026-12']) {
      expect(runFile('live', f), f).toBe('');
      expect(shape(), f).toBe(before);
    }
  });

  it('two payments that already share an ID are named, and nothing is changed', () => {
    build('twins', ORDER);
    const s = person({}, 'twins');
    const ch = chamber(s, 'Twins', 'solo', 'twins');
    for (const [ref, m] of [['TW 0001', 'bank'], ['TW0001', 'other']])
      q(`insert into public.payments (chamber_id, user_id, plan, months, amount_pkr, method, reference) values ('${ch}', '${s}', 'solo', 1, 1500, '${m}', '${ref}')`, 'twins');
    expect(runFile('twins', 'stage1-2026-12')).toMatch(/same transaction ID: 1 and 2/);
    expect(q(`select to_regprocedure('public.email_ready()') is null`, 'twins')).toBe('t');
    q(`update public.payments set status = 'rejected' where id = 2`, 'twins');
    expect(runFile('twins', 'stage1-2026-12')).toBe('');
    expect(q('select chamber_name, payer_name from public.payments where id = 1', 'twins')).toBe('Twins|Senior Twins');
  });

  it('referrals can be switched on afterwards, without running payments.sql again', () => {
    build('later', [...ORDER, 'stage1-2026-12', 'referrals']);
    const [s, admin] = [person({}, 'later'), person({ admin: true }, 'later')];
    const ch = chamber(s, 'Later', 'solo', 'later');
    const id = ok(pay(s, ch, 'LA-0001', { db: 'later' }));
    expect(JSON.parse(ok(as(admin, `select public.admin_payments('pending')`, 'aal1', 'later')))).toHaveLength(1);
    ok(decide(admin, id, true, 'later'));
    expect(JSON.parse(ok(as(admin, `select public.admin_refund_payment(${id})`, 'aal1', 'later'))).referrerDaysTaken).toBe(0);
    expect(runFile('later', 'stage1-2026-12')).toBe('');
  });
});
