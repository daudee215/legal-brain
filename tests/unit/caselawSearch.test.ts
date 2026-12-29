import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { decodePrecedents, searchCited, type RawPrecedents } from '../../src/lib/precedents';
import { cachedSearch, searchItems } from '../../src/lib/search';
import { blendResults, fuseRanks } from '../../src/lib/semantic/vectors';

describe('case names typed with "vs" or "versus"', () => {
  const titles = [{ t: 'Tariq Pervez v. The State' }, { t: 'Bashir Ahmad v. Province of Punjab' }];
  const f = (x: { t: string }) => [x.t];

  it.each(['v', 'v.', 'vs', 'vs.', 'versus', 'v/s', 'VS'])('searchItems finds the case typed with "%s"', (word) => {
    expect(searchItems(titles, `Tariq Pervez ${word} The State`, f)).toEqual([titles[0]]);
  });
  it('still searches for the word when nothing else was typed', () => {
    expect(searchItems([{ t: 'Letters versus words' }, { t: 'Rent' }], 'versus', f)).toEqual([{ t: 'Letters versus words' }]);
  });

  it.each(['v.', 'vs', 'vs.', 'versus'])('Most cited finds the case typed with "%s"', (word) => {
    const { list } = decodePrecedents(JSON.parse(readFileSync('public/caselaw/precedents.json', 'utf8')) as RawPrecedents);
    expect(searchCited(list, `Tariq Pervez ${word} The State`)[0]?.citation).toBe('1995 SCMR 1345');
  });
});

describe('searching a long list', () => {
  it('builds each item’s search text once, and only when a search needs it', () => {
    const items = [{ t: 'Bail granted' }, { t: 'Rent dispute' }];
    const fields = vi.fn((x: { t: string }) => [x.t]);
    const search = cachedSearch(fields);
    expect(search(items, '')).toBe(items);
    expect(fields).not.toHaveBeenCalled();
    for (const q of ['b', 'ba', 'BAIL', 'bail granted']) expect(search(items, q)).toEqual([items[0]]);
    expect(fields).toHaveBeenCalledTimes(items.length);
  });
});

describe('Smart search results', () => {
  const words = Array.from({ length: 120 }, (_, i) => `w${i}`);
  const meaning = ['m1', 'w3', 'm2'];
  it('puts the best of both rankings first and keeps every word match after them', () => {
    const out = blendResults(meaning, words, 50);
    expect(out.slice(0, 5)).toEqual(fuseRanks([meaning, words.slice(0, 50)]).slice(0, 5));
    expect(new Set(out)).toEqual(new Set([...words, 'm1', 'm2']));
    expect(out).toHaveLength(122);
    expect(out.slice(-2)).toEqual(['w118', 'w119']);
  });
});
