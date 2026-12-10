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
    expect(caseStatusLink('ihc', 'W.P. 12/2026')).toBeNull();
    expect(caseStatusLink('lhc', '')).toBeNull();
  });
});

describe('Sindh High Court case status', () => {
  it('searches the number and year at cases.shc.gov.pk', () => {
    const l = caseStatusLink('shc', 'C.P. No. D-1500 of 2024');
    expect(l?.label).toBe('Case status on the SHC website');
    const u = new URL(l!.href);
    expect(u.origin + u.pathname).toBe('https://cases.shc.gov.pk/khi/web/index.php');
    expect(u.searchParams.get('r')).toBe('cases/search-result');
    expect(u.searchParams.get('CasesSearch[CASENO]')).toBe('1500');
    expect(u.searchParams.get('CasesSearch[CASEYEAR]')).toBe('2024');
  });

  it('has no link for Peshawar', () => {
    expect(caseStatusLink('phc', 'W.P. 1101-B/2019')).toBeNull();
  });
});
