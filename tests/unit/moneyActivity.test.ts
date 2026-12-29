import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/dates', async (load) => {
  const real = await load<typeof import('../../src/lib/dates')>();
  return { ...real, pktDateKey: vi.fn(real.pktDateKey) };
});

import { pktDateKey } from '../../src/lib/dates';
import { recentActivity } from '../../src/lib/repo';
import { samplePractice as seed } from '../fixtures/samplePractice';
import type { Db } from '../../src/types';

describe('recentActivity in a large practice', () => {
  it('works out each day once, not again for every comparison of the sort', async () => {
    const [c] = seed.cases;
    const hearings = Array.from({ length: 500 }, (_, i) => ({ date: `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}T0${i % 10}:00:00+05:00`, proceedings: `h${i}` }));
    const db: Db = { ...seed, cases: [{ ...c, hearings }], diary: [], docs: [], fees: [] };
    vi.mocked(pktDateKey).mockClear();
    const items = await recentActivity('2026-12-31', 5, db);
    expect(vi.mocked(pktDateKey).mock.calls.length).toBeLessThanOrEqual(hearings.length);
    const newest = hearings.map((h) => h.date).sort().reverse().slice(0, 5);
    expect(items.map((i) => i.date)).toEqual(newest);
  });
});
