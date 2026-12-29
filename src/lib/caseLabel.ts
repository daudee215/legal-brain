import type { Case, Court } from '../types';

/** A case in a list to choose from: two cases can have the same title, so its number is added (or the chamber's file number, or the court). */
export function caseLabel(c: Pick<Case, 'title' | 'caseNo' | 'fileNo' | 'courtId'>, courts: Pick<Court, 'id' | 'shortName'>[]): string {
  const mark = c.caseNo.trim() || c.fileNo || courts.find((x) => x.id === c.courtId)?.shortName;
  return mark ? `${c.title} (${mark})` : c.title;
}
