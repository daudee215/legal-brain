import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sql = readFileSync('supabase/storage.sql', 'utf8');
const policy = (op: string) => sql.match(new RegExp(`create policy chamber_files_${op} [^;]*;`))?.[0] ?? '';

describe('chamber file storage rules (supabase/storage.sql)', () => {
  it('lets any member open a file', () => {
    expect(policy('read')).toContain('public.can_use_file(name)');
  });

  it('needs the Upload documents right to add, replace or delete one', () => {
    for (const op of ['insert', 'update', 'delete']) expect(policy(op)).toContain('public.can_change_file(name)');
    const fn = sql.slice(sql.indexOf('function public.can_change_file'));
    expect(fn).toContain("public.role_allows(v_role, 'documents.upload'");
    // the same right the app's role guard asks for when the docs list changes
    expect(readFileSync('src/lib/roleGuard.ts', 'utf8')).toMatch(/docs: 'documents\.upload'/);
  });
});
