import { describe, expect, it } from 'vitest';
import { allowedPath } from '../../supabase/functions/backup-read/paths';

const file = (p: string) => `/storage/v1/object/chamber-files/${p}`;

describe('what the backup token may read', () => {
  it('reads the backed-up tables, the file list and single files', () => {
    expect(allowedPath('GET', '/rest/v1/chambers?select=*&order=id')).toBe(true);
    expect(allowedPath('POST', '/storage/v1/object/list/chamber-files')).toBe(true);
    expect(allowedPath('GET', file('3f1c0000-0000-0000-0000-000000000001/d1-Plaint.pdf'))).toBe(true);
    expect(allowedPath('GET', file('3f1c/billing/r1-Receipt%20(1).pdf'))).toBe(true);
  });
  it('never steps out of the files folder, in any spelling', () => {
    expect(allowedPath('GET', file('../../../../auth/v1/admin/users'))).toBe(false);
    expect(allowedPath('GET', file('%2e%2e/%2e%2e/%2e%2e/%2e%2e/auth/v1/admin/users'))).toBe(false);
    expect(allowedPath('GET', file('%2E%2E/x'))).toBe(false);
    expect(allowedPath('GET', file('%252e%252e/x'))).toBe(false);
    expect(allowedPath('GET', file('a/.%2e/x'))).toBe(false);
    expect(allowedPath('GET', file('a%2f..%2fx'))).toBe(false);
    expect(allowedPath('GET', file('a\\..\\x'))).toBe(false);
    expect(allowedPath('GET', file('a/./x'))).toBe(false);
    expect(allowedPath('GET', file('%zz'))).toBe(false);
  });
  it('nothing else: other tables, writes, other buckets', () => {
    expect(allowedPath('GET', '/rest/v1/ai_usage?select=*&order=id')).toBe(false);
    expect(allowedPath('POST', file('x'))).toBe(false);
    expect(allowedPath('GET', '/storage/v1/object/other-bucket/x')).toBe(false);
    expect(allowedPath('GET', '/auth/v1/admin/users')).toBe(false);
  });
});
