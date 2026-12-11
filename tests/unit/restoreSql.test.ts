import { describe, expect, it } from 'vitest';
import { dollarTag, RESTORE_ORDER, restoreSql } from '../../scripts/backup/restore-sql.mjs';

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
  });

  it('refuses something that is not a backup', () => {
    expect(() => restoreSql({ format: 'other' })).toThrow('not a Wakeel Pro backup');
  });
});
