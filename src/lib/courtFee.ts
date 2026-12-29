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
  /** Islamabad only: s.35A of the federal Act makes the fee on this suit 15% less or more. Not applied to `fee`. */
  s35A?: 'less' | 'more';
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

/**
 * Court fee in Islamabad (ICT) under the federal Court Fees Act, 1870, Schedule I, as published by Pakistan Code:
 * a slab scale in annas (16 annas = 1 rupee), at most Rs 3,000 on a plaint or memorandum of appeal.
 */
export const ICT_COURT_FEES = {
  source: 'https://pakistancode.gov.pk/pdffiles/administrator9d60b89fa3dd51147d677e764c8772e3.pdf',
  checked: '2026-12-12',
  cap: 3_000,
  /** [up to this value, for every this many rupees or part of them above the last limit, this fee in rupees]. */
  slabs: [
    [5, 5, 6 / 16],
    [100, 5, 6 / 16],
    [1_000, 10, 12 / 16],
    [5_000, 100, 5],
    [10_000, 250, 10],
    [20_000, 500, 15],
    [30_000, 1_000, 20],
    [50_000, 2_000, 20],
    [Infinity, 5_000, 25],
  ] as const,
};

/**
 * S. 35A(1): the fees "leviable on the institution of suits specified in Schedule I … shall be reduced by fifteen per-centum where the value …
 * exceeds two thousand rupees but does not exceed fifteen thousand rupees; and shall be increased by fifteen per centum where the value …
 * exceeds fifteen thousand rupees." Only flagged, not worked out: how the filing office applies it, and whether it goes above the Rs 3,000
 * maximum, is not yet confirmed.
 */
function s35A(value: number, kind: FeeKind): CourtFee['s35A'] {
  if ((kind !== 'plaint' && kind !== 'possession-s9') || value <= 2_000) return undefined;
  return value <= 15_000 ? 'less' : 'more';
}

/** Sch. I numbering in the federal text: No. 2 possession, No. 4 late review, No. 5 early review. */
export const ICT_FEE_BASIS: Record<FeeKind, string> = {
  plaint: 'Sch. I, No. 1',
  appeal: 'Sch. I, No. 1',
  'possession-s9': 'Sch. I, No. 2',
  'review-late': 'Sch. I, No. 4',
  'review-early': 'Sch. I, No. 5',
};

export function islamabadCourtFee(value: number, kind: FeeKind): CourtFee {
  if (!Number.isFinite(value) || value < 0) throw new Error('Enter the value of the subject-matter');
  let raw = value > 0 ? ICT_COURT_FEES.slabs[0][2] : 0; // "does not exceed five rupees: six annas"
  let from = 5;
  for (const [upTo, step, fee] of ICT_COURT_FEES.slabs.slice(1)) {
    if (value <= from) break;
    raw += Math.ceil((Math.min(value, upTo) - from) / step) * fee;
    from = upTo;
  }
  const capped = raw > ICT_COURT_FEES.cap;
  const fullFee = Math.min(raw, ICT_COURT_FEES.cap); // exact: annas are sixteenths of a rupee
  const half = kind === 'possession-s9' || kind === 'review-early';
  return { fee: half ? fullFee / 2 : fullFee, fullFee, capped, basis: ICT_FEE_BASIS[kind], mayBeExempt: false, s35A: s35A(value, kind) };
}

/**
 * Court fee in Khyber Pakhtunkhwa under the Court Fees Act, 1870, Schedule I, No. 1 as substituted by the Khyber
 * Pakhtunkhwa Finance Act, 2011 (the KP Code's text). No later KP Finance Act on the KP Code (2013–2025) changes it.
 */
export const KP_COURT_FEES = {
  source: 'https://kpcode.kp.gov.pk/uploads/THE_COURT-FEES_ACT,_1870._.pdf',
  abolition: 'https://kpcode.kp.gov.pk/uploads/1978_14_THE_Khyber_Pakhtunkhwa_COURT_FEES_(ABOLITION)_ORDINANCE_1978._.pdf',
  checked: '2026-12-13',
  /** "Seven-and-a half percent (7.5%) … subject to a minimum of five hundred rupees and a maximum of fifteen thousand" */
  rate: 0.075,
  min: 500,
  cap: 15_000,
  /** KP Court Fees (Abolition) Ordinance, 1978, s.2(b): no court fee in a civil case of up to Rs 25,000. */
  abolitionLimit: 25_000,
};

export function kpCourtFee(value: number, kind: FeeKind): CourtFee & { minimum: boolean } {
  if (!Number.isFinite(value) || value < 0) throw new Error('Enter the value of the subject-matter');
  const raw = value * KP_COURT_FEES.rate;
  const capped = raw > KP_COURT_FEES.cap;
  const minimum = raw < KP_COURT_FEES.min;
  const fullFee = Math.round(Math.min(Math.max(raw, KP_COURT_FEES.min), KP_COURT_FEES.cap) * 100) / 100;
  const half = kind === 'possession-s9' || kind === 'review-early';
  return {
    fee: half ? Math.round((fullFee / 2) * 100) / 100 : fullFee,
    fullFee,
    capped,
    minimum,
    basis: ICT_FEE_BASIS[kind],
    mayBeExempt: kind !== 'review-early' && kind !== 'review-late' && value <= KP_COURT_FEES.abolitionLimit,
  };
}
