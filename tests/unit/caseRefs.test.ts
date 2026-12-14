// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { caseKey, caseRefs, matchCaseRefs } from '../../scripts/lib/caseRefs.mjs';
import { citationLinks } from '../../src/lib/citationLinks';
import { decodeCaseLinks, decodePrecedents, type RawPrecedents } from '../../src/lib/precedents';

describe('cases cited by case number', () => {
  it('reads the case number as each court writes it', () => {
    expect(caseKey('W.P No. 2469-P of 2022')).toBe('wp:2469P:2022');
    expect(caseKey('Writ Petition-258-2019')).toBe('wp:258:2019');
    expect(caseKey('Crl. Appeal 132466/18')).toBe('cra:132466:2018');
    expect(caseKey('Civil Revision 828-11')).toBe('cr:828:2011');
    expect(caseKey('J. Cr.A 96-M of 2018')).toBe('cra:96M:2018');
    expect(caseKey('Suit for damages')).toBeNull();
    const refs = caseRefs('upheld in Writ Petition No. 8 of 2020 and in C. R. No. 828 / 2011, under s.115 C.P.C.');
    expect(refs.map((r) => r.key)).toEqual(['wp:8:2020', 'cr:828:2011']);
  });

  const own = new Map([
    ['wp:1343P:2020', { id: 'phc-a', caseNo: 'W.P No. 1343-P of 2020', title: 'M/s A.K Tariq Foundry v. Government of Pakistan', date: '2022-12-02' }],
  ]);
  const citing = { id: 'phc-b', caseNo: 'W.P No. 10-P of 2023', date: '2023-11-28' };

  it('links only when the court, number, bench, an earlier date and a party name all agree', () => {
    const text = 'reliance was placed on M/s A.K Tari Foundry v. Government of Pakistan (W.P No. 1343-P/2020), wherein';
    expect(matchCaseRefs(citing, text, own)).toEqual([{ id: 'phc-a', ref: 'W.P No. 1343-P/2020' }]);
    // another party's petition with the same number
    expect(matchCaseRefs(citing, 'the petitioner Gul Khan filed W.P No. 1343-P/2020 before', own)).toEqual([]);
    // the Abbottabad bench's register, not Peshawar's
    expect(matchCaseRefs(citing, 'Foundry v. Government (W.P No. 1343-A/2020)', own)).toEqual([]);
    // cited before it was decided: not the same case
    expect(matchCaseRefs({ ...citing, date: '2021-01-01' }, text, own)).toEqual([]);
  });

  it('shows both ways in the reader, from the published links file', () => {
    const index = decodePrecedents(JSON.parse(readFileSync('public/caselaw/precedents.json', 'utf8')) as RawPrecedents);
    const links = decodeCaseLinks(JSON.parse(readFileSync('public/caselaw/case-links.json', 'utf8')));
    const [[to, ref]] = links.cites.get('ihc-42368')!;
    expect(to).toBe('ihc-14533');
    const { cites } = citationLinks(index, 'ihc-42368', undefined, [], links);
    expect(cites).toContainEqual({ cite: ref, ourId: 'ihc-14533', count: 0, byNumber: true });
    const { citedBy } = citationLinks(index, 'ihc-14533', undefined, [], links);
    expect(citedBy?.ids).toContain('ihc-42368');
  });
});
