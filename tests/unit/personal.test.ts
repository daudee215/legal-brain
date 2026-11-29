import { beforeEach, describe, expect, it } from 'vitest';
import { _personalForTest, setHidden, toggleBookmark } from '../../src/lib/personal';

describe('personal data (bookmarks, hidden cards)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    _personalForTest().reset();
  });

  it('bookmarks a judgment, newest first, and unbookmarks it', () => {
    toggleBookmark('sc-1');
    toggleBookmark('shc-2');
    expect(_personalForTest().get().bookmarks).toEqual(['shc-2', 'sc-1']);
    toggleBookmark('sc-1');
    expect(_personalForTest().get().bookmarks).toEqual(['shc-2']);
  });

  it('keeps it on this device', () => {
    toggleBookmark('ihc-9');
    const saved = JSON.parse(window.localStorage.getItem('lb.me.v1.local') ?? '{}');
    expect(saved.bookmarks).toEqual(['ihc-9']);
    expect(saved.updatedAt).toBeTruthy();
  });

  it('hides and shows a card without duplicates', () => {
    setHidden('fees', true);
    setHidden('fees', true);
    expect(_personalForTest().get().hidden).toEqual(['fees']);
    setHidden('fees', false);
    expect(_personalForTest().get().hidden).toEqual([]);
  });
});
