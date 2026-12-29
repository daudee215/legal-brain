// @vitest-environment node
/**
 * The setup files as text: what they promise each other. The rules themselves are tried on a real database in
 * stage1SqlDb.test.ts.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (f: string) => readFileSync(`supabase/${f}.sql`, 'utf8');
const drill = readFileSync('scripts/backup/drill/restore-drill.sh', 'utf8');
/** The documented order, with this file last. */
const order = [...new Set([.../FILES="([^"]+)"/.exec(drill)![1].split(/\s+/).filter(Boolean), 'stage1-2026-12'])];
const functions = (f: string) => [...read(f).matchAll(/^create or replace function public\.(\w+)/gm)].map((m) => m[1]);
const stage1 = read('stage1-2026-12');

describe('setup files', () => {
  it('a file whose functions a later file replaces stops when it is run again', () => {
    const replaced = order.filter((f, i) => order.slice(i + 1).some((g) => functions(g).some((x) => functions(f).includes(x))));
    expect(replaced).toContain('schema');
    expect(replaced).toContain('payments');
    for (const f of replaced) {
      const lines = read(f).split('\n').filter((l) => l.trim() && !l.startsWith('--'));
      expect(lines[0], f).toBe('begin;');
      expect(lines.slice(1, 5).join('\n'), f).toMatch(/if to_regprocedure\('public\.(mfa_ok\(\)|payment_ref_key\(text\))'\) is not null then\n\s+raise exception 'Not run:/);
      expect(lines.at(-1), f).toBe('commit;');
    }
  });

  it('no header tells the operator to run one of those files again', () => {
    for (const f of order) expect(read(f), f).not.toMatch(/re-run (schema|role-guard|reminders|safety|status-links|admin|ai|payments)\.sql/);
  });
});

describe('stage 1 SQL', () => {
  it('is one piece, and does not tell readers of this public repository whether it has been run', () => {
    const lines = stage1.split('\n').filter((l) => l.trim() && !l.startsWith('--'));
    expect(lines[0]).toBe('begin;');
    expect(lines.at(-1)).toBe('commit;');
    expect(stage1).not.toMatch(/not (applied|run) yet|live project/i);
    expect(stage1).toContain("to_regprocedure('public.email_ready()')"); // how the operator finds out
  });

  it('every function has a fixed search path, and the server-only ones are closed', () => {
    const heads = [...stage1.matchAll(/^create or replace function public\.(\w+)[\s\S]*?\bas \$\$/gm)];
    expect(heads.length).toBeGreaterThan(15);
    for (const [head, name] of heads) if (/security definer/.test(head)) expect(head, name).toMatch(/set search_path = public/);
    for (const sig of ['payment_ref_key(text)', 'payment_referral(uuid, bigint)', 'digest_for(uuid, uuid, text)'])
      expect(stage1).toContain(`revoke all on function public.${sig} from public, anon, authenticated;`);
  });

  it('new payment columns may be empty, so an older backup still goes back in', () => {
    const added = stage1.match(/alter table public\.payments add column .*/g)!;
    expect(added).toHaveLength(8);
    for (const line of added) expect(line).not.toMatch(/not null/);
  });

  it('the app calls the replaced functions with the same arguments', () => {
    const args = (sql: string, name: string) => new RegExp(`function public\\.${name}(\\([^)]*\\))`).exec(sql)?.[1];
    for (const [f, name] of [['payments', 'submit_payment'], ['payments', 'admin_payments'], ['payments', 'admin_decide_payment'], ['admin', 'admin_overview'], ['admin', 'account_deletion_plan'], ['admin', 'delete_my_account'], ['safety', 'restore_backup'], ['hardening-2026-12b', 'send_my_digest'], ['status-links', 'list_status_links'], ['ai', 'ai_spend']])
      expect(args(stage1, name), name).toBe(args(read(f), name));
  });
});
