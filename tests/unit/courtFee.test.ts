import { describe, expect, it } from 'vitest';
import { punjabCourtFee } from '../../src/lib/courtFee';

describe('Punjab court fee (Court Fees Act 1870, Sch. I, Punjab Code text)', () => {
  it('7.5% of the value, rounded to the nearest 50 paisa', () => {
    expect(punjabCourtFee(100_000, 'plaint')).toMatchObject({ fee: 7_500, capped: false, mayBeExempt: false });
    expect(punjabCourtFee(30_003, 'appeal').fee).toBe(2_250); // 2,250.225 → 2,250
    expect(punjabCourtFee(30_007, 'appeal').fee).toBe(2_250.5); // 2,250.525 → 2,250.50
  });
  it('never more than Rs 15,000', () => {
    expect(punjabCourtFee(5_000_000, 'plaint')).toMatchObject({ fee: 15_000, fullFee: 15_000, capped: true });
  });
  it('half for a s.9 possession suit and an early review, full for a late review', () => {
    expect(punjabCourtFee(100_000, 'possession-s9').fee).toBe(3_750);
    expect(punjabCourtFee(5_000_000, 'review-early').fee).toBe(7_500);
    expect(punjabCourtFee(100_000, 'review-late').fee).toBe(7_500);
  });
  it('flags civil suits of up to Rs 25,000 for the 1983 abolition, not appeals', () => {
    expect(punjabCourtFee(25_000, 'plaint').mayBeExempt).toBe(true);
    expect(punjabCourtFee(25_001, 'plaint').mayBeExempt).toBe(false);
    expect(punjabCourtFee(20_000, 'appeal').mayBeExempt).toBe(false);
  });
  it('refuses a negative value', () => {
    expect(() => punjabCourtFee(-1, 'plaint')).toThrow();
  });
});
