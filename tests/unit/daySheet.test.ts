import { describe, expect, it } from 'vitest';
import { daySheet } from '../../src/lib/daySheet';
import type { HearingRow } from '../../src/lib/repo';

const court = (id: string, name: string) => ({ id, name, shortName: name, level: 'HC', city: 'Lahore' }) as HearingRow['court'];
const row = (id: string, c: HearingRow['court'], entry?: Partial<NonNullable<HearingRow['entry']>>, hearings: { date: string; proceedings: string }[] = []): HearingRow =>
  ({
    case: { id, title: `Case ${id}`, caseNo: `${id}/2026`, stage: 'Arguments', assignedTo: ['m1'], hearings },
    court: c,
    entry: entry ? { date: '2026-12-12', courtId: c.id, bench: '', courtRoom: '', srNo: 0, caseId: id, ...entry } : undefined,
  }) as HearingRow;

describe('day sheet', () => {
  it('groups by court and room, in cause-list order, with the last proceedings before the day', () => {
    const lhc = court('lhc', 'Lahore High Court');
    const dist = court('pb-lahore', 'District & Sessions Courts Lahore');
    const g = daySheet(
      [
        row('b', lhc, { courtRoom: 'Court 3', srNo: 14 }),
        row('a', lhc, { courtRoom: 'Court 3', srNo: 2 }, [
          { date: '2026-11-01', proceedings: 'Notice issued' },
          { date: '2026-11-20', proceedings: 'Adjourned for arguments' },
          { date: '2026-12-12', proceedings: 'today, not before' },
        ]),
        row('c', lhc, { courtRoom: 'Court 10', srNo: 1 }),
        row('d', dist),
      ],
      [{ id: 'm1', name: 'Arooj' }],
      '2026-12-12',
    );
    expect(g.map((x) => `${x.court}|${x.room}`)).toEqual(['District & Sessions Courts Lahore|', 'Lahore High Court|Court 3', 'Lahore High Court|Court 10']);
    expect(g[1].rows.map((r) => r.caseId)).toEqual(['a', 'b']);
    expect(g[1].rows[0]).toMatchObject({ srNo: 2, last: 'Adjourned for arguments', counsel: 'Arooj' });
  });
});
