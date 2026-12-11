import { describe, expect, it } from 'vitest';
import { keysToForget } from '../../src/lib/cloud/forgetOnSignOut';

const keys = ['lb.db.v1', 'lb.lang', 'lb.theme', 'lb.assistant.chats.u1', 'lb.me.v1.u1', 'lb.priv.v1.u1.c1', 'lb.cloud.meta.v1', 'lb.caselawKeys', 'lb.files.pending.v1'];

describe('forget on sign-out', () => {
  it("removes the person's traces but keeps the device's own practice and settings", () => {
    expect(keysToForget(keys, { unsentShared: false, unsentPrivate: false })).toEqual(['lb.assistant.chats.u1', 'lb.me.v1.u1', 'lb.priv.v1.u1.c1', 'lb.cloud.meta.v1', 'lb.caselawKeys']);
  });
  it('keeps anything not yet sent', () => {
    expect(keysToForget(keys, { unsentShared: true, unsentPrivate: true })).toEqual(['lb.assistant.chats.u1', 'lb.me.v1.u1', 'lb.caselawKeys']);
  });
});
