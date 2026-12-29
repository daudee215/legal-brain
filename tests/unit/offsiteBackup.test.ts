// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkPassphrase, open, seal } from '../../scripts/backup/crypto.mjs';
import { isMissingTable, isNotReachable, splitListing, TABLES, transport } from '../../scripts/backup/offsite-backup.mjs';
import { safeRelative } from '../../scripts/backup/open-backup.mjs';

const PASS = 'correct horse battery staple 42';

describe('off-site backup encryption', () => {
  it('round-trips bytes and hides the plain text', () => {
    const plain = Buffer.from(JSON.stringify({ client: 'Mr. Ahmed', fee: 50000 }));
    const sealed = seal(plain, PASS);
    expect(sealed.subarray(0, 4).toString()).toBe('WPB1');
    expect(sealed.includes(Buffer.from('Ahmed'))).toBe(false);
    expect(open(sealed, PASS).equals(plain)).toBe(true);
  });

  it('never seals the same bytes the same way twice', () => {
    const plain = Buffer.from('same');
    expect(seal(plain, PASS).equals(seal(plain, PASS))).toBe(false);
  });

  it('refuses a wrong passphrase and a tampered file', () => {
    const sealed = seal(Buffer.from('secret'), PASS);
    expect(() => open(sealed, `${PASS}x`)).toThrow(/Wrong passphrase/);
    const bad = Buffer.from(sealed);
    bad[bad.length - 1] ^= 1;
    expect(() => open(bad, PASS)).toThrow(/Wrong passphrase|damaged/);
    expect(() => open(Buffer.from('nope'), PASS)).toThrow(/Not a Wakeel Pro backup/);
  });

  it('insists on a long passphrase', () => {
    expect(() => checkPassphrase('short')).toThrow(/20 characters/);
    expect(() => checkPassphrase(undefined)).toThrow();
    expect(() => checkPassphrase(PASS)).not.toThrow();
  });
});

describe('off-site backup helpers', () => {
  it('copies the chamber tables, but not the in-database restore points', () => {
    const names = TABLES.map(([n]) => n);
    expect(names).toEqual(expect.arrayContaining(['chambers', 'members', 'chamber_data', 'chamber_billing']));
    expect(names).not.toContain('chamber_backups');
  });

  it('copies private cases too, and the read window and grants list the same tables', () => {
    const names = TABLES.map(([n]) => n);
    expect(names).toContain('user_private_data');
    const fn = readFileSync('supabase/functions/backup-read/paths.ts', 'utf8');
    const inFn = [...(/const TABLES = \[([^\]]+)\]/.exec(fn)![1].matchAll(/'(\w+)'/g))].map((m) => m[1]);
    const sql = readFileSync('supabase/backup-grants.sql', 'utf8');
    const inSql = [...(/array\[([^\]]+)\]/.exec(sql)![1].matchAll(/'(\w+)'/g))].map((m) => m[1]);
    expect(inFn.sort()).toEqual([...names].sort());
    expect(inSql.sort()).toEqual([...names].sort());
    // Tables are read in pages ordered by their key; user_private_data's key has two columns.
    expect(fn).toContain('&order=[a-z_,]+$');
  });

  it('backs up the business records, and only they may be skipped when not yet readable', () => {
    const names = TABLES.map(([n]) => n);
    expect(names).toEqual(expect.arrayContaining(['payments', 'billing_settings', 'app_admins', 'ai_credits']));
    const optional = TABLES.filter((t) => (t[2] as { optional?: boolean } | undefined)?.optional).map(([n]) => n);
    expect(optional).toEqual(expect.arrayContaining(['referral_codes', 'referral_credits']));
    expect(optional).not.toContain('chamber_data');
    expect(optional).not.toContain('members');
    expect(isNotReachable(403, '{"error":"path not allowed"}')).toBe(true);
    expect(isNotReachable(401, '')).toBe(true);
    expect(isNotReachable(400, 'permission denied for table payments')).toBe(true);
    expect(isNotReachable(500, 'boom')).toBe(false);
  });

  it('tells folders from files in a storage listing', () => {
    const { files, folders } = splitListing('abc', [
      { name: 'billing', id: null },
      { name: 'f1.pdf', id: '1', metadata: { size: 10, mimetype: 'application/pdf' } },
    ]);
    expect(folders).toEqual(['abc/billing']);
    expect(files).toEqual([{ path: 'abc/f1.pdf', size: 10, type: 'application/pdf' }]);
    const stamp = (e: object) => splitListing('', [{ name: 'f', id: '1', ...e }]).files[0].stamp;
    expect(stamp({ updated_at: 't1', metadata: { eTag: '"a"' } })).not.toBe(stamp({ updated_at: 't1', metadata: { eTag: '"b"' } }));
    expect(stamp({ updated_at: 't1' })).toBeUndefined(); // no way to tell: downloaded every night
    expect(splitListing('', [{ name: 'x', id: null }]).folders).toEqual(['x']);
  });

  it('skips tables whose SQL has not been run yet', () => {
    expect(isMissingTable(404, '')).toBe(true);
    expect(isMissingTable(400, 'relation "public.status_links" does not exist')).toBe(true);
    expect(isMissingTable(401, 'JWT expired')).toBe(false);
  });

  it('keeps restored files inside the output folder', () => {
    expect(safeRelative('abc/f1.pdf').replace(/\\/g, '/')).toBe('abc/f1.pdf');
    expect(safeRelative('../../etc/passwd').replace(/\\/g, '/')).toBe('etc/passwd');
    expect(safeRelative('/abs/x').replace(/\\/g, '/')).toBe('abs/x');
  });
});

describe('off-site backup transport', () => {
  it('goes through the read-only backup-read function with a token, never sending a service key', async () => {
    const seen: Array<[string, RequestInit]> = [];
    const send = transport('https://x.supabase.co', undefined, 'tok', async (u: string | URL | Request, i?: RequestInit) => {
      seen.push([String(u), i ?? {}]);
      return new Response('[]');
    });
    await send('/rest/v1/chambers?select=*&order=id', { headers: { Range: '0-499' } });
    const [u, i] = seen[0];
    expect(u).toBe('https://x.supabase.co/functions/v1/backup-read');
    expect((i.headers as Record<string, string>)['x-backup-token']).toBe('tok');
    expect(JSON.parse(String(i.body))).toEqual({ method: 'GET', path: '/rest/v1/chambers?select=*&order=id', range: '0-499' });
    expect(JSON.stringify(i)).not.toMatch(/apikey|Authorization/);
  });

  it('uses a service key directly when one is given, and refuses with neither', () => {
    expect(() => transport('https://x', undefined, undefined)).toThrow(/BACKUP_TOKEN/);
    expect(typeof transport('https://x', 'svc', undefined)).toBe('function');
  });
});
