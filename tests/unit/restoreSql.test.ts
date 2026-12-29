// @vitest-environment node
/** The restore files as text. They are run on a real database in restoreSqlDb.test.ts. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TABLES } from '../../scripts/backup/offsite-backup.mjs';
import { renamePrivate } from '../../scripts/backup/rename-private.mjs';
import { chamberSql, dollarTag, RESTORE_ORDER, restoreSql } from '../../scripts/backup/restore-sql.mjs';

const doc = {
  format: 'wakeel-pro-backup',
  takenAt: '2026-12-11T15:14:21Z',
  tables: {
    members: [{ chamber_id: 'c1', user_id: 'u1', email: 'a@x.pk', role: 'senior' }],
    chambers: [{ id: 'c1', name: "Khan's chamber" }],
    chamber_data: [{ chamber_id: 'c1', data: { note: 'costs $5 $$ end' } }],
  },
};

describe('restore SQL', () => {
  it('loads parents before children and only the tables in the backup', () => {
    const sql = restoreSql(doc);
    expect(sql).toContain("array['chambers', 'members', 'chamber_data']");
    expect(RESTORE_ORDER.indexOf('chambers')).toBeLessThan(RESTORE_ORDER.indexOf('members'));
    expect(RESTORE_ORDER.indexOf('chambers')).toBeLessThan(RESTORE_ORDER.indexOf('payments'));
    expect([...RESTORE_ORDER].sort()).toEqual(TABLES.map(([t]) => t).sort());
  });

  it('tells psql the file is UTF-8 before the first word of data, also on Windows', () => {
    const commands = restoreSql(doc).split('\n').filter((l) => !l.startsWith('--'));
    expect(commands[0]).toBe('\\encoding UTF8');
    const one = chamberSql(doc, 'c1');
    expect(one.indexOf("set local client_encoding = 'UTF8'")).toBeLessThan(one.indexOf('costs $5'));
    expect(one).not.toMatch(/^\\/m); // no psql commands: it is also pasted into the SQL editor
  });

  it('names the columns it fills, never the ones Postgres works out itself, and replaces what setup filled in', () => {
    const sql = restoreSql(doc);
    expect(sql).toContain("a.attgenerated = ''");
    expect(sql).toMatch(/insert into public\.%1\$I \(%2\$s\) overriding system value select %2\$s from wpb_s on conflict/);
    expect(sql).toMatch(/when t = 'billing_settings' then '\(id\) do update set '/);
  });

  it('writes the old and new ids beside the restore file, in a path psql can read', () => {
    expect(restoreSql(doc)).not.toContain('\\copy');
    expect(restoreSql(doc, "C:\\Khan's\\people.csv").trim().split('\n').at(-1)).toMatch(/^\\copy \(select old_id, new_id .*\) to 'C:\/Khan''s\/people\.csv' csv$/);
  });

  it('quotes the data so nothing in it can end the quote', () => {
    const sql = restoreSql(doc);
    const tag = /select (\$wpb_[0-9a-f]+\$)/.exec(sql)![1];
    const body = sql.split(tag)[1];
    expect(JSON.parse(body).tables.chambers[0].name).toBe("Khan's chamber");
    expect(dollarTag('$wpb_')).toMatch(/^\$wpb_[0-9a-f]{12}\$$/);
  });

  it('swaps people to their new accounts, keeps triggers off while loading and moves id counters on', () => {
    const sql = restoreSql(doc);
    expect(sql).toContain('join auth.users u on lower(u.email) = o.email');
    expect(sql).toContain('replace(doc::text, r.old::text, r.new::text)');
    expect(sql).toContain('disable trigger user');
    expect(sql).toContain('overriding system value');
    expect(sql).toContain('setval(pg_get_serial_sequence');
    expect(sql.trim().endsWith('commit;')).toBe(true);
    expect(sql).toContain('u.email_confirmed_at is not null'); // never to an account that has not shown the email is theirs
  });

  it('refuses something that is not a backup', () => {
    expect(() => restoreSql({ format: 'other' })).toThrow('not a Wakeel Pro backup');
    expect(() => chamberSql({ format: 'other' }, 'c1')).toThrow('not a Wakeel Pro backup');
  });

  it('writes one chamber with its own quote, so an apostrophe in a client note cannot end it', () => {
    const more = { ...doc, tables: { ...doc.tables, chamber_data: [{ chamber_id: 'c1', data: { note: "client's brother" } }, { chamber_id: 'c2', data: { note: 'other' } }] } };
    const sql = chamberSql(more, 'c1');
    const tag = /select (\$wpb_[0-9a-f]+\$)/.exec(sql)![1];
    expect(JSON.parse(sql.split(tag)[1])).toEqual({ id: 'c1', people: [{ user_id: 'u1', email: 'a@x.pk' }], data: { note: "client's brother" } });
    expect(sql).toMatch(/update public\.chamber_data set data = d->'data', version = version \+ 1/);
    expect(() => chamberSql(more, 'c3')).toThrow('that chamber is not in this backup');
  });
});

describe('private folders after a move', () => {
  it('take their owner\'s new id; those of people who have not signed up again wait', () => {
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
    const out = mkdtempSync(join(tmpdir(), 'wpb-rename-'));
    try {
      expect(renamePrivate(out, '')).toEqual({ renamed: 0, waiting: 0 });
      for (const n of [1, 2]) {
        mkdirSync(join(out, 'files', 'users', id(n)), { recursive: true });
        writeFileSync(join(out, 'files', 'users', id(n), 'd1-Plaint.pdf'), String(n));
      }
      expect(renamePrivate(out, `${id(1)},${id(5)}\r\n${id(3)},${id(6)}\r\n`)).toEqual({ renamed: 1, waiting: 1 });
      expect(readFileSync(join(out, 'files', 'users', id(5), 'd1-Plaint.pdf'), 'utf8')).toBe('1');
      expect(existsSync(join(out, 'files', 'users', id(1)))).toBe(false);
      // Later the second person is back.
      expect(renamePrivate(out, `${id(1)},${id(5)}\n${id(2)},${id(7)}\n`)).toEqual({ renamed: 1, waiting: 0 });
      expect(() => renamePrivate(out, '../../x,y')).toThrow(/people.csv/);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  });
});

describe('the written steps for a new project', () => {
  const docs = readFileSync('docs/backups.md', 'utf8');
  const documented = [.../run the setup files in this order[^:]*: ([^.]+)\./.exec(docs)![1].matchAll(/`([\w-]+)`/g)].map((m) => m[1]);
  const drill = /FILES="([^"]+)"/.exec(readFileSync('scripts/backup/drill/restore-drill.sh', 'utf8'))![1].split(/\s+/).filter(Boolean);

  it('list the same files as the drill, with referrals before the payments that need it', () => {
    expect(documented).toEqual(drill);
    expect(drill).toContain('referrals');
    expect(drill.indexOf('referrals')).toBeLessThan(drill.indexOf('payments'));
    // The grants skip tables that are not there yet, so every backed-up table comes first.
    const made = (f: string) => [...readFileSync(`supabase/${f}.sql`, 'utf8').matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);
    const before = drill.slice(0, drill.indexOf('backup-grants')).flatMap(made);
    expect(TABLES.map(([t]) => String(t)).filter((t) => !before.includes(t))).toEqual([]);
  });

  it('send people to the new project before they are asked to sign up on it, and the restore comes after', () => {
    const at = (text: string) => {
      const i = docs.indexOf(text);
      expect(i, text).toBeGreaterThan(0);
      return i;
    };
    const steps = [at('NEXT_PUBLIC_SUPABASE_URL'), at('Ask everyone to sign up again'), at('psql "<connection string>"'), at('rename-private.mjs'), at('When more people have signed up')];
    expect(steps).toEqual([...steps].sort((x, y) => x - y));
  });
});
