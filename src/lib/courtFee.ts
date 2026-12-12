/**
 * Court fee in Punjab under the Court Fees Act, 1870, Schedule I, as published by the Punjab Code (consolidated with
 * the Punjab Finance Acts up to 2024). Only what that text says: an advocate must check the current schedule before
 * filing. Other provinces have their own amendments and are not covered.
 */
export const PUNJAB_COURT_FEES = {
  source: 'https://punjabcode.punjab.gov.pk/uploads/articles/the-court-fees-act-1870-pdf.pdf',
  abolition: 'https://punjabcode.punjab.gov.pk/uploads/articles/THE_PUNJAB_COURT_FEES_%28ABOLITION%29_ORDINANCE%2C_1983.doc.pdf',
  checked: '2026-12-12',
  /** Sch. I, No. 1: seven-and-a-half per centum of the value … */
  rate: 0.075,
  /** … subject to a maximum of fifteen thousand rupees. */
  cap: 15_000,
  /** The Punjab Code's note: court fee is abolished in civil suits involving amounts up to Rs 25,000 (Ordinance X of 1983). */
  abolitionLimit: 25_000,
};

export type FeeKind = 'plaint' | 'appeal' | 'possession-s9' | 'review-early' | 'review-late';

export const FEE_KINDS: { id: FeeKind; basis: string }[] = [
  { id: 'plaint', basis: 'Sch. I, No. 1' },
  { id: 'appeal', basis: 'Sch. I, No. 1' },
  { id: 'possession-s9', basis: 'Sch. I, No. 2' },
  { id: 'review-early', basis: 'Sch. I, No. 4' },
  { id: 'review-late', basis: 'Sch. I, No. 3' },
];

/** "Rounded to the nearest fifty paisas." */
const toHalfRupee = (n: number) => Math.round(n * 2) / 2;

export interface CourtFee {
  fee: number;
  /** The fee on the plaint or memorandum of appeal before halving, and whether the Rs 15,000 cap applied. */
  fullFee: number;
  capped: boolean;
  basis: string;
  /** A civil suit of up to Rs 25,000: the 1983 Ordinance may abolish the fee. */
  mayBeExempt: boolean;
}

export function punjabCourtFee(value: number, kind: FeeKind): CourtFee {
  if (!Number.isFinite(value) || value < 0) throw new Error('Enter the value of the subject-matter');
  const raw = value * PUNJAB_COURT_FEES.rate;
  const capped = raw > PUNJAB_COURT_FEES.cap;
  const fullFee = toHalfRupee(Math.min(raw, PUNJAB_COURT_FEES.cap));
  const half = kind === 'possession-s9' || kind === 'review-early';
  const basis = FEE_KINDS.find((k) => k.id === kind)!.basis;
  return {
    fee: half ? toHalfRupee(fullFee / 2) : fullFee,
    fullFee,
    capped,
    basis,
    mayBeExempt: (kind === 'plaint' || kind === 'possession-s9') && value <= PUNJAB_COURT_FEES.abolitionLimit,
  };
}
