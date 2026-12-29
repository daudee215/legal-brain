// @vitest-environment node
/**
 * The database rules themselves, on a real, throwaway Postgres built from the setup files: who may change what (the
 * same table as roleGuard.test.ts), patch saves (the same edits as patch.test.ts), fees that only seniors see, and
 * chambers that see nothing of each other. Nothing live is touched. Skipped unless PG_BIN names a Postgres "bin"
 * folder; GitHub runs it on every push and pull request (.github/workflows/e2e.yml):
 *   PG_BIN="C:/Program Files/PostgreSQL/18/bin" npx vitest run tests/unit/rulesSqlDb.test.ts --maxWorkers=2
 * PG_PORT (default 54335) is optional.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as Patch from '../../src/lib/cloud/patch';
import type * as RoleGuard from '../../src/lib/roleGuard';

const BIN = process.env.PG_BIN ?? '';
const PORT = process.env.PG_PORT ?? '54335';
const ENV = { ...process.env, PGCLIENTENCODING: 'UTF8', PGOPTIONS: '-c client_min_messages=error' };
const ORDER = /FILES="([^"]+)"/.exec(readFileSync('scripts/backup/drill/restore-drill.sh', 'utf8'))![1].split(/\s+/).filter((f) => f && f !== 'stage1-2026-12');
const server = ['-h', 'localhost', '-p', PORT, '-U', 'postgres'];

let work = '';
let db = 'next';
function psql(input: string, args: string[] = []) {
  const r = spawnSync(join(BIN, 'psql'), [...server, '-d', db, '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', ...args], { input, env: ENV, encoding: 'utf8', maxBuffer: 1e8 });
  return { out: r.stdout.replace(/\r/g, '').trim(), err: r.stderr.trim() };
}
/** As the database owner. Throws on an error. */
function q(sql: string): string {
  const r = psql(sql);
  if (r.err) throw new Error(r.err);
  return r.out;
}
/** As a signed-in person, or as a visitor who is not signed in. */
const as = (uid: string | null, sql: string) =>
  psql(`do $$ begin perform set_config('request.jwt.claim.sub', '${uid ?? ''}', false); perform set_config('request.jwt.claims', '${uid ? `{"sub":"${uid}","role":"authenticated","aal":"aal1"}` : ''}', false); end $$; set role ${uid ? 'authenticated' : 'anon'};\n${sql}`);
const lit = (x: unknown) => (x === undefined ? 'null' : `$j$${JSON.stringify(x)}$j$::jsonb`);

// The rule table and the patch cases are written once, for the app: here the app's functions are answered by the database.
const edits: [unknown, unknown, unknown][] = [];
vi.mock('../../src/lib/roleGuard', async (original) => {
  const app = await original<typeof RoleGuard>();
  const dataChangeProblem: typeof app.dataChangeProblem = (role, saved, next, user) => {
    const uuid = user && `00000000-0000-4000-8000-${Buffer.from(user).toString('hex').padStart(12, '0')}`;
    const sent = (x: unknown) => (user ? lit(x).replaceAll(`"${user}"`, `"${uuid}"`) : lit(x));
    return q(`select public.data_change_problem('${role}', ${sent(saved)}, ${sent(next)}, ${uuid ? `'${uuid}'` : 'null'})`) || null;
  };
  return { ...app, dataChangeProblem, isOutcomeOnly: (a: unknown, b: unknown) => q(`select public.cases_outcome_only(${lit(a)}, ${lit(b)})`) === 't' };
});
vi.mock('../../src/lib/cloud/patch', async (original) => {
  const app = await original<typeof Patch>();
  const applyPatch: typeof app.applyPatch = (base, patch) => {
    const made = app.applyPatch(base, patch);
    edits.push([base, patch, made]);
    return made;
  };
  return { ...app, applyPatch };
});

beforeAll(() => {
  if (!BIN) return;
  work = mkdtempSync(join(tmpdir(), 'wakeel-rules-'));
  const pg = join(work, 'pg');
  mkdirSync(pg);
  spawnSync(join(BIN, 'initdb'), ['-D', pg, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-locale'], { env: ENV });
  const up = spawnSync(join(BIN, 'pg_ctl'), ['-D', pg, '-o', `-p ${PORT} -c listen_addresses=localhost -c fsync=off -c shared_buffers=32MB`, '-l', join(work, 'pg.log'), '-w', 'start'], { env: ENV, stdio: 'ignore' });
  if (up.status !== 0) throw new Error('Postgres did not start');
  // Without stage1-2026-12.sql, and with it.
  for (const [name, files] of [['live', ORDER], ['next', [...ORDER, 'stage1-2026-12']]] as const) {
    spawnSync(join(BIN, 'createdb'), [...server, name], { env: ENV });
    db = name;
    q(`alter database ${name} set search_path = "$user", public, extensions`);
    q(readFileSync('scripts/backup/drill/supabase-stubs.sql', 'utf8'));
    // A Supabase project opens new tables to the API roles unless a file says otherwise.
    q('alter default privileges in schema public grant all on tables to anon, authenticated, service_role; grant all on storage.objects to anon, authenticated');
    for (const f of files) {
      const file = join(work, 'cur.sql');
      writeFileSync(file, readFileSync(`supabase/${f}.sql`, 'utf8').replace(/^create extension if not exists (pg_net|pg_cron).*$/gim, ''));
      const { err } = psql('', ['-1', '-f', file]);
      if (err) throw new Error(`${f}: ${err}`);
    }
  }
}, 120_000);

afterAll(() => {
  if (!work) return;
  spawnSync(join(BIN, 'pg_ctl'), ['-D', join(work, 'pg'), '-m', 'immediate', '-w', 'stop'], { env: ENV, stdio: 'ignore' });
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

if (BIN) {
  await import('./roleGuard.test');
  await import('./patch.test');
}

describe.skipIf(!BIN)('the database rules', { timeout: 30_000 }, () => {
  it('apply_half_patch rebuilds every edit of patch.test.ts exactly as the app does', () => {
    expect(edits.length).toBeGreaterThan(300);
    const rows = edits.map(([base, patch, made]) => `(${lit(base)}, ${lit(patch)}, ${lit(made)})`).join(',\n');
    expect(q(`select count(*) from (values ${rows}) v(b, p, e) where public.apply_half_patch(b, p) is distinct from e`)).toBe('0');
    expect(psql(`select public.apply_half_patch('{"k":[{"id":"a"}]}', '{"k":{"put":[],"del":[],"ids":["a","zz"]}}')`).err).toMatch(/unknown item/);
  });

  describe.each(['live', 'next'])('on the %s database', (name) => {
    const ids: Record<string, string> = {};
    let a = '';
    let b = '';
    const FEES = '{"fees":[{"id":"f1","agreed":150000}]}';
    const save = (who: string, kind: string, data: string, version = 1) => as(ids[who], `select public.save_chamber_doc('${a}', '${kind}', '${data}', ${version})`);

    beforeAll(() => {
      if (!BIN) return;
      db = name;
      for (const p of ['senior', 'junior', 'clerk', 'other', 'late']) ids[p] = q(`insert into auth.users (email) values ('${p}@example.pk') returning id`);
      a = as(ids.senior, `select public.create_chamber('Chamber A', 'Senior A', 'firm')`).out;
      b = as(ids.other, `select public.create_chamber('Chamber B', 'Senior B', 'firm')`).out;
      expect(save('senior', 'billing', FEES).out).toBe('2');
      expect(save('senior', 'data', '{"cases":[{"id":"k1","title":"A v State","hearings":[]}]}').out).toBe('2');
    });

    const invite = (role: string) => as(ids.senior, `insert into public.invites (chamber_id, role, created_by) values ('${a}', '${role}', '${ids.senior}') returning code`).out;
    const accept = (who: string, code: string) => as(ids[who], `select public.accept_invite('${code}', '${who}')`);

    it('an invite lets one person in, with its own role, once', () => {
      for (const role of ['junior', 'clerk']) {
        const code = invite(role);
        expect(accept(role, code).out).toBe(a);
        expect(accept('late', code).err).toMatch(/already used/);
      }
      const old = invite('senior');
      q(`update public.invites set expires_at = now() - interval '1 minute' where code = '${old}'`);
      expect(accept('late', old).err).toMatch(/expired/);
      expect(q(`select string_agg(role, ' ' order by role) from public.members where chamber_id = '${a}'`)).toBe('clerk junior senior');
    });

    it('fees reach the senior only, and only the senior can change them', () => {
      const read = 'select data from public.chamber_billing';
      expect(JSON.parse(as(ids.senior, read).out)).toEqual(JSON.parse(FEES));
      for (const who of ['junior', 'clerk']) {
        expect(as(ids[who], 'select count(*) from public.chamber_data').out, who).toBe('1');
        expect(as(ids[who], read), who).toEqual({ out: '', err: '' });
        // Copies of the fees are kept as restore points too.
        expect(as(ids[who], `select count(*) from public.chamber_backups`).out || '0', who).toBe('0');
        expect(save(who, 'billing', '{}', 2).err, who).toMatch(/only a senior/);
        expect(as(ids[who], `select public.save_chamber_patch('${a}', 'billing', '{}'::jsonb, 2)`).err, who).toMatch(/only a senior/);
        expect(as(ids[who], `update public.chamber_billing set data = '{}'`).err || 'none changed', who).toMatch(/permission denied|none changed/);
      }
      expect(JSON.parse(as(ids.senior, read).out)).toEqual(JSON.parse(FEES));
    });

    it('a chamber sees and changes nothing of another', () => {
      q(`insert into storage.objects (bucket_id, name) values ('chamber-files', '${a}/doc_1-Plaint.pdf')`);
      invite('junior');
      const tables = ['chambers', 'members', 'chamber_data', 'chamber_billing', 'invites', 'chamber_activity', 'chamber_backups'];
      for (const who of [ids.other, ids.late, null]) {
        for (const t of tables) {
          const r = as(who, `select count(*) from public.${t} where ${t === 'chambers' ? 'id' : 'chamber_id'} = '${a}'`);
          expect(r.err ? /permission denied/.test(r.err) && '0' : r.out, t).toBe('0');
        }
        expect(as(who, `select count(*) from storage.objects where name like '${a}/%'`).out).toBe('0');
      }
      expect(as(ids.senior, `select count(*) from storage.objects where name like '${a}/%'`).out).toBe('1');
      const call = (sql: string) => as(ids.other, sql).err;
      expect(call(`select public.save_chamber_doc('${a}', 'data', '{}', 2)`)).toMatch(/not a member/);
      expect(call(`select public.save_chamber_patch('${a}', 'data', '{}', 2)`)).toMatch(/not a member/);
      expect(call(`insert into public.members (chamber_id, user_id, role, name) values ('${a}', '${ids.other}', 'senior', 'x')`)).toMatch(/permission denied|row-level security/);
      expect(call(`insert into public.invites (chamber_id, role, created_by) values ('${a}', 'senior', '${ids.other}')`)).toMatch(/row-level security/);
      expect(as(ids.other, `select count(*) from public.chamber_data`).out).toBe('1');
      expect(as(ids.other, `select chamber_id from public.chamber_data`).out).toBe(b);
    });

    it('a clerk cannot rewrite a case through either way of saving, or raise their own role', () => {
      const patch = '{"cases":{"put":[{"id":"k1","title":"Changed","hearings":[]}],"del":[]}}';
      expect(save('clerk', 'data', '{"cases":[]}', 2).err).toMatch(/may not change "cases"/);
      expect(as(ids.clerk, `select public.save_chamber_patch('${a}', 'data', '${patch}', 2)`).err).toMatch(/may not change "cases"/);
      as(ids.clerk, `update public.members set role = 'senior' where user_id = '${ids.clerk}'`);
      expect(q(`select role from public.members where user_id = '${ids.clerk}'`)).toBe('clerk');
      expect(as(ids.clerk, `select public.save_chamber_patch('${a}', 'data', '{"diary":{"put":[{"id":"d1"}],"del":[]}}', 2)`).out).toBe('3');
      expect(as(ids.junior, `select public.save_chamber_patch('${a}', 'data', '${patch}', 2)`).out).toBe('-1'); // someone saved since
      expect(as(ids.junior, `select public.save_chamber_patch('${a}', 'data', '${patch}', 3)`).out).toBe('4');
    });

    it('a chamber always keeps a senior', () => {
      const leave = (who: string) => as(ids[who], `delete from public.members where user_id = '${ids[who]}'`);
      expect(leave('senior').err).toMatch(/needs a senior/);
      expect(as(ids.senior, `update public.members set role = 'junior' where user_id = '${ids.senior}'`).err).toMatch(/needs a senior/);
      expect(as(ids.senior, `update public.members set role = 'senior' where user_id = '${ids.junior}'`).err).toBe('');
      expect(leave('senior').err).toBe('');
      expect(as(ids.senior, 'select count(*) from public.chamber_data').out).toBe('0');
    });
  });
});
