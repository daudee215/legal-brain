// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { citationLinks } from '../../src/lib/citationLinks';
import { decodePrecedents, type RawPrecedents } from '../../src/lib/precedents';

const index = decodePrecedents(JSON.parse(readFileSync('public/caselaw/precedents.json', 'utf8')) as RawPrecedents);

describe('citation links on a judgment', () => {
  it('lists the cases a judgment cites once each, our own copies first, without its own citation', () => {
    const body = ['Reliance is placed on PLD 2005 Lahore 470 and 1995 SCMR 1345.', 'See again 1995 SCMR 1345 and PLD 2018 Lah 198.'];
    const { cites } = citationLinks(index, 'x-1', 'PLD 2018 Lah 198', body);
    expect(cites.map((c) => c.cite)).toEqual(['PLD 2005 Lah 470', '1995 SCMR 1345']);
    expect(cites[0].ourId).toBe('pcl-104269');
  });
  it('finds the judgments here that cite this one', () => {
    const { citedBy } = citationLinks(index, 'pcl-104269', undefined, []);
    expect(citedBy?.cite).toBe('PLD 2005 Lah 470');
    expect(citedBy!.count).toBeGreaterThan(10);
    expect(citedBy!.ids).not.toContain('pcl-104269');
  });
  it('has nothing to say about an uncited judgment', () => {
    expect(citationLinks(index, 'nobody', undefined, ['No citations here.'])).toEqual({ cites: [], citedBy: null });
  });
});
