// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseScListPage, parseScPages, scCaseNo } from '../../scripts/causelists/adapters/sc.mjs';
import { pdfItems } from '../../scripts/causelists/lib/pdf.mjs';
import { parseCaseNo, sameCaseNo } from '../../src/lib/causeList';

const F = 'tests/fixtures/causelists/';

describe('Supreme Court cause lists (scp.gov.pk)', () => {
  it('finds the final and supplementary lists, the latest revision only, and skips proposed lists and notices', () => {
    const lists = parseScListPage(readFileSync(`${F}sc-causelist-page.html`, 'utf8'));
    const finals = lists.filter((l) => l.kind === 'final' && l.registry === 'isb');
    expect(finals.map((l) => l.from)).toEqual(['2026-12-07', '2026-12-14']);
    expect(finals[0].url).toBe('https://scp.gov.pk/documents/CauseLists/isb/fcl_48_07dec2026_11dec2026_r5.pdf');
    expect(lists.find((l) => l.registry === 'lhr')).toMatchObject({ kind: 'final', from: '2026-12-07', to: '2026-12-11' });
    expect(lists.some((l) => /pcl_|DN_/i.test(l.url))).toBe(false);
  });

  it('reads a supplementary list: bench, judges, case and parties', async () => {
    const e = parseScPages(await pdfItems(readFileSync(`${F}sc-scl-565.pdf`)), { date: '2026-12-11' });
    expect(e).toHaveLength(4);
    expect(e[0]).toMatchObject({ courtRoom: 'Bench III', srNo: 1, caseNo: 'C.P.L.A. 3545/2026' });
    expect(e[0].bench).toContain('JUSTICE MUHAMMAD ALI MAZHAR');
    expect(e[0].title).toMatch(/^National Highway Authority .* v\. M\/s\. LIMAK/);
  });

  it('reads the Lahore registry week, one day at a time', async () => {
    const pages = await pdfItems(readFileSync(`${F}sc-fcl-33-l.pdf`));
    const all = parseScPages(pages, { registry: 'lhr' });
    expect(all).toHaveLength(45);
    expect(all.every((x) => x.courtRoom === 'Lahore Branch Registry' && x.bench && x.title)).toBe(true);
    expect(parseScPages(pages, { date: '2026-12-11', registry: 'lhr' })).toHaveLength(5);
    expect(all[0]).toMatchObject({ caseNo: 'C.P.L.A. 328-L/2017', title: 'Mst. Rahat v. Mst. Yasmin, etc', date: '2026-12-07' });
  });

  it('writes case numbers the app matches against what lawyers type', () => {
    expect(scCaseNo('C.P.L.A.226/2026')).toBe('C.P.L.A. 226/2026');
    expect(scCaseNo('Crl.P.L.A.98- Q/2019')).toBe('Crl.P.L.A. 98-Q/2019');
    expect(sameCaseNo(parseCaseNo('CPLA 226 of 2026'), parseCaseNo(scCaseNo('C.P.L.A.226/2026')!))).toBe(true);
  });
});
