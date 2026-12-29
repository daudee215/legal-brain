import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { caselawKey } from '../../src/lib/cloud/caselawKeys';

const reported = vi.hoisted(() => [] as string[]);
vi.mock('../../src/lib/errorReport', () => ({ reportError: async (e: Error) => void reported.push(e.message) }));

const answer = (status: number, body: unknown = {}) => vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }));
const signedIn = window as unknown as { __lbE2ECloud?: unknown };

beforeEach(() => {
  reported.length = 0;
  window.localStorage.clear();
  signedIn.__lbE2ECloud = { userId: 'u1', email: 'a@b.pk', chamber: { id: 'c1', name: 'C' }, members: [] };
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete signedIn.__lbE2ECloud;
});

describe('a judgment key the server does not give', () => {
  it('is reported to the operator with the court, never the judgment', async () => {
    answer(503);
    await expect(caselawKey('gbsac-55')).rejects.toMatchObject({ reason: 'not_ready' });
    answer(200, { keys: {} });
    await expect(caselawKey('gbsac-55')).rejects.toMatchObject({ reason: 'not_ready' });
    expect(reported).toEqual(['Judgment key refused: HTTP 503, gbsac', 'Judgment key refused: HTTP 200, gbsac']);
  });

  it('is not reported when the lawyer is signed out, at the daily limit or offline', async () => {
    answer(401);
    await expect(caselawKey('lhc-1')).rejects.toMatchObject({ reason: 'signed_out' });
    answer(429);
    await expect(caselawKey('lhc-1')).rejects.toMatchObject({ reason: 'limit' });
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(caselawKey('lhc-1')).rejects.toMatchObject({ reason: 'offline' });
    answer(200, { keys: { 'lhc-1': 'a2V5' } });
    expect(await caselawKey('lhc-1')).toBe('a2V5');
    expect(reported).toEqual([]);
  });
});
