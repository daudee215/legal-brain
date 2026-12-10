import { describe, expect, it } from 'vitest';
import { caseStatusLink } from '../../src/lib/courtStatusLinks';

describe('court case-status links', () => {
  it('Lahore: the court’s last-hearing PDF for the case number, all seats', () => {
    const l = caseStatusLink('lhc', 'W.P. No. 20185 of 2026');
    expect(l?.href).toBe(
      'https://data.lhc.gov.pk/case_management/last_hearing_status_pdf?courtName=All%20Courts&bench=&caseNumber=20185&hearingDate=&partyName=',
    );
    expect(caseStatusLink('lhc', 'Crl. Misc. 1234-B/26')?.href).toContain('caseNumber=1234&');
  });
  it('other courts keep their general page', () => {
    expect(caseStatusLink('shc', 'C.P. 12/2026')).toBeNull();
    expect(caseStatusLink('lhc', '')).toBeNull();
  });
});
