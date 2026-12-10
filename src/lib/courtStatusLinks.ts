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

const BUILDERS: Record<string, (caseNo: string) => string | null> = { lhc };

export function caseStatusLink(courtId: string, caseNo: string): { href: string; label: string } | null {
  const href = BUILDERS[courtId]?.(caseNo) ?? null;
  return href ? { href, label: 'Last hearing on the LHC website' } : null;
}
