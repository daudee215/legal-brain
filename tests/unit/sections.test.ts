// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module
import { sectionsCited } from '../../scripts/lib/sections.mjs';
// @ts-expect-error plain JS module
import { validSections } from '../../scripts/fill-sections.mjs';

const valid = validSections() as Record<string, Set<string>>;

describe('the sections a judgment cites', () => {
  it('reads lists, sub-sections, Articles and CPC Orders, and keeps only real sections', () => {
    const text =
      'petition under section 497(2) Cr.P.C. for offences under sections 302, 324 and 34 PPC read with Article 199 of the Constitution; ' +
      'application under Order XXXIX Rules 1 & 2 CPC; S. 12(2) C.P.C.; section 9999 PPC; Article 129(g) of the Qanun-e-Shahadat Order';
    expect(sectionsCited(text, valid)).toEqual([
      'crpc-1898:497', 'ppc-1860:302', 'ppc-1860:324', 'ppc-1860:34', 'cpc-1908:12', 'qso-1984:129', 'constitution-1973:199', 'cpc-1908:O. XXXIX',
    ]);
  });
  it('puts the most cited first and stops at the limit', () => {
    expect(sectionsCited('section 302 PPC. section 324 PPC. section 324 PPC.', valid)).toEqual(['ppc-1860:324', 'ppc-1860:302']);
    expect(sectionsCited('sections 302, 324, 34, 109 PPC', valid, 2)).toHaveLength(2);
  });
  it('does not take a section without its law, or another province’s Civil Servants Act', () => {
    expect(sectionsCited('under section 497 of the Act', valid)).toEqual([]);
    expect(sectionsCited('section 9 of the Punjab Civil Servants Act', valid)).toEqual([]);
    expect(sectionsCited('section 9 of the Civil Servants Act, 1973', valid)).toEqual(['civil-servants-1973:9']);
  });
  it('the counts file agrees with the Case Law lists', () => {
    const counts = JSON.parse(readFileSync('public/caselaw/sections.json', 'utf8')) as Record<string, number>;
    const tally: Record<string, number> = {};
    for (const court of ['ihc', 'lhc', 'pakistancaselaw', 'phc', 'sc', 'shc']) {
      for (const row of JSON.parse(readFileSync(`public/caselaw/${court}/index.json`, 'utf8')) as { sections?: string[] }[]) {
        for (const s of row.sections ?? []) tally[s] = (tally[s] ?? 0) + 1;
      }
    }
    expect(counts).toEqual(tally);
    for (const key of Object.keys(counts)) {
      const [law, no] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
      expect(valid[law]?.has(no), key).toBe(true);
    }
  });
});
