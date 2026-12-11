import { describe, expect, it } from 'vitest';
import { firstSteps } from '../../src/lib/firstSteps';

const kase = (h = 0) => ({ hearings: Array.from({ length: h }, () => ({ date: '2026-01-01', proceedings: '' })) }) as never;

describe('first steps', () => {
  it('ticks off what the data shows', () => {
    const s = firstSteps({ cases: [kase(1), ...Array.from({ length: 9 }, () => kase())], causeList: [], settings: [{ profile: { phone: '0300' } }] as never }, { team: false, remindersOn: false });
    expect(Object.fromEntries(s.map((x) => [x.id, x.done]))).toEqual({ case: true, ten: true, hearing: true, causeList: false, letterhead: true, reminders: false });
  });
  it('adds the team step only for chambers and firms in the cloud', () => {
    const empty = { cases: [], causeList: [], settings: [] };
    expect(firstSteps(empty, { team: false, remindersOn: false }).map((x) => x.id)).not.toContain('team');
    const withTeam = firstSteps({ ...empty, members: [1, 2] }, { team: true, remindersOn: true });
    expect(withTeam.find((x) => x.id === 'team')?.done).toBe(true);
    expect(withTeam.every((x) => x.id === 'team' || x.id === 'reminders' || !x.done)).toBe(true);
  });
});
