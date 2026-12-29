import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetAccount, forgetOnSignOut, keysToForget } from '../../src/lib/cloud/forgetOnSignOut';

const keys = ['lb.db.v1', 'lb.lang', 'lb.theme', 'lb.assistant.chats.u1', 'lb.me.v1.u1', 'lb.priv.v1.u1.c1', 'lb.cloud.meta.v1', 'lb.caselawKeys', 'lb.files.pending.v1'];

describe('forget on sign-out', () => {
  it("removes the person's traces but keeps the device's own practice and settings", () => {
    expect(keysToForget(keys, () => false)).toEqual(['lb.assistant.chats.u1', 'lb.me.v1.u1', 'lb.priv.v1.u1.c1', 'lb.cloud.meta.v1', 'lb.caselawKeys']);
  });
  it("keeps the bookmarks of the device's own practice", () => {
    expect(keysToForget(['lb.me.v1.local', 'lb.me.v1.u1'], () => false)).toEqual(['lb.me.v1.u1']);
  });
  it('keeps anything not yet sent: private copies one by one, and changes put aside for their owner', () => {
    const more = [...keys, 'lb.priv.v1.u1.c2', 'lb.cloud.unsent.v1.u1.c1.x'];
    expect(keysToForget(more, (k) => k.endsWith('.c1'))).toEqual(['lb.assistant.chats.u1', 'lb.me.v1.u1', 'lb.cloud.meta.v1', 'lb.caselawKeys', 'lb.priv.v1.u1.c2']);
  });
});

describe('judgments kept for reading without signal', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([
    ['signing out', () => forgetOnSignOut(null)],
    ['deleting the account', () => forgetAccount('u1', false)],
  ])('go when %s', async (_what, go) => {
    const remove = vi.fn(async () => true);
    vi.stubGlobal('caches', { delete: remove });
    await go();
    expect(remove.mock.calls).toEqual([['wakeel-judgments']]);
  });
  it('do not stop a sign-out when the browser refuses', async () => {
    vi.stubGlobal('caches', { delete: async () => Promise.reject(new DOMException('no', 'SecurityError')) });
    await expect(forgetOnSignOut(null)).resolves.toBeUndefined();
  });
});
