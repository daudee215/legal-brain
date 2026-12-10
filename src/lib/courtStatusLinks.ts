/**
 * Links straight to a court's own public case-status search for one case number. They open on the court's website in
 * the lawyer's browser: the app fetches nothing from the court. (The Lahore site answers only from inside Pakistan.)
 */
import { parseCaseNo } from './causeList';

/** Lahore High Court "last hearing status", as a PDF, for every case with this number at all four seats. */
function lhc(caseNo: string): string | null {
  const n = parseCaseNo(caseNo)?.number ?? caseNo.match(/\b(\d{2,6})\b/)?.[1];
  if (!n) return null;
  const q = new URLSearchParams({ courtName: 'All Courts', bench: '', caseNumber: n, hearingDate: '', partyName: '' });
  return `https://data.lhc.gov.pk/case_management/last_hearing_status_pdf?${q.toString().replace(/\+/g, '%20')}`;
}

/**
 * Sindh High Court case search (cases.shc.gov.pk, a plain GET form, no CAPTCHA; checked 11 Dec 2026): every case with
 * this number and year — usually one to three, of different types — with its last hearing, next date and status.
 * The Karachi database also answers for Mirpur Khas. Peshawar HC has no public search by case number.
 */
function shc(caseNo: string): string | null {
  const c = parseCaseNo(caseNo);
  const n = c?.number ?? caseNo.match(/\b(\d{2,6})\b/)?.[1];
  if (!n) return null;
  const q = new URLSearchParams({ r: 'cases/search-result', 'CasesSearch[CASENO]': n });
  if (c?.year) q.set('CasesSearch[CASEYEAR]', c.year);
  return `https://cases.shc.gov.pk/khi/web/index.php?${q.toString()}`;
}

const BUILDERS: Record<string, { build: (caseNo: string) => string | null; label: string }> = {
  lhc: { build: lhc, label: 'Last hearing on the LHC website' },
  shc: { build: shc, label: 'Case status on the SHC website' },
};

export function caseStatusLink(courtId: string, caseNo: string): { href: string; label: string } | null {
  const b = BUILDERS[courtId];
  const href = b?.build(caseNo) ?? null;
  return href && b ? { href, label: b.label } : null;
}
