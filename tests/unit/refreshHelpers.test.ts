import { describe, expect, it } from 'vitest';
import { onlyKeysChanged } from '../../scripts/ci/only-timestamps-changed.mjs';
import { prunable } from '../../scripts/ci/prune-judgment-cache.mjs';

const VOLATILE = new Set(['generatedAt', 'checkedAt', 'updatedAt', 'error']);
const meta = (over: Record<string, unknown> = {}) => ({
  generatedAt: '2026-11-29T12:47:21.756Z',
  sources: [
    { id: 'federal', status: 'ok', count: 1036, checkedAt: '2026-11-29T12:47:21.756Z', updatedAt: '2026-11-29T12:47:21.756Z' },
    { id: 'punjab', status: 'unreachable', error: 'did not answer (UND_ERR_CONNECT_TIMEOUT)', count: 0, ...over },
  ],
});

describe('statute refresh: a date-only change is dropped', () => {
  it('ignores new times and a different wording of the same failure', () => {
    const later = { ...meta({ error: 'did not answer (ENETUNREACH)', checkedAt: '2027-01-02T03:00:00.000Z' }), generatedAt: '2027-01-02T03:00:00.000Z' };
    expect(onlyKeysChanged(meta(), later, VOLATILE)).toBe(true);
  });
  it('keeps a change of count or status', () => {
    expect(onlyKeysChanged(meta(), meta({ count: 3 }), VOLATILE)).toBe(false);
    expect(onlyKeysChanged(meta(), meta({ status: 'ok' }), VOLATILE)).toBe(false);
  });
});

describe('judgment refresh: cache pruning', () => {
  it('removes only the PDFs of judgments the library holds', () => {
    const ids = new Set(['phc-11', 'phc-12']);
    expect(prunable(['11.pdf', '12.html', '13.pdf', '14.none', 'listing.json'], 'phc', ids)).toEqual(['11.pdf', '12.html']);
    expect(prunable(['11.pdf'], 'ihc', ids)).toEqual([]);
  });
});
