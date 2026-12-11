import { describe, expect, it } from 'vitest';
import { problems } from '../../scripts/backup/check-backup.mjs';

const good = () => ({
  format: 'wakeel-pro-backup',
  tables: {
    chambers: [{ id: 'c1' }, { id: 'c2' }],
    members: [{ chamber_id: 'c1', role: 'senior' }, { chamber_id: 'c2', role: 'junior' }],
    chamber_data: [{ chamber_id: 'c1', data: {} }, { chamber_id: 'c2', data: { cases: [] } }],
    chamber_billing: [{ chamber_id: 'c1' }, { chamber_id: 'c2' }],
  },
});

describe('backup check', () => {
  it('passes a whole backup', () => {
    expect(problems(good())).toEqual([]);
  });

  it('catches missing tables, rows and links', () => {
    expect(problems({ format: 'x' })).toEqual(['not a Wakeel Pro backup']);
    const a = good();
    delete (a.tables as Record<string, unknown>).chamber_billing;
    expect(problems(a)).toEqual(['chamber_billing missing']);
    const b = good();
    b.tables.chamber_data.pop();
    expect(problems(b)).toContain('a chamber has no data row');
    const c = good();
    c.tables.members.push({ chamber_id: 'gone', role: 'junior' });
    expect(problems(c)).toContain('a member points at a missing chamber');
    const d = good();
    (d.tables.chamber_data[0] as { data: unknown }).data = null;
    expect(problems(d)).toContain('a data row is empty');
  });
});
