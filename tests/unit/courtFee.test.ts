import { describe, expect, it } from 'vitest';
import { islamabadCourtFee, kpCourtFee, punjabCourtFee } from '../../src/lib/courtFee';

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

describe('Islamabad court fee (federal Court Fees Act 1870, Sch. I, Pakistan Code text)', () => {
  it('follows the slab scale, each part of a step counting as a whole step', () => {
    expect(islamabadCourtFee(5, 'plaint').fee).toBe(0.375); // six annas
    expect(islamabadCourtFee(6, 'plaint').fee).toBe(0.75); // + six annas for the part of the next five rupees
    expect(islamabadCourtFee(100, 'plaint').fee).toBe(7.5); // 6 annas + 19 × 6 annas
    expect(islamabadCourtFee(1_000, 'plaint').fee).toBe(75); // + 90 × 12 annas
    expect(islamabadCourtFee(50_000, 'plaint').fee).toBe(1_175);
    expect(islamabadCourtFee(55_000, 'plaint').fee).toBe(1_200);
    expect(islamabadCourtFee(50_001, 'appeal').fee).toBe(1_200);
  });
  it('never more than Rs 3,000', () => {
    expect(islamabadCourtFee(415_000, 'plaint')).toMatchObject({ fee: 3_000, capped: false });
    expect(islamabadCourtFee(5_000_000, 'plaint')).toMatchObject({ fee: 3_000, capped: true });
  });
  it('half for a s.9 possession suit and an early review, with the federal numbering', () => {
    expect(islamabadCourtFee(5_000_000, 'possession-s9')).toMatchObject({ fee: 1_500, basis: 'Sch. I, No. 2' });
    expect(islamabadCourtFee(5_000_000, 'review-early')).toMatchObject({ fee: 1_500, basis: 'Sch. I, No. 5' });
    expect(islamabadCourtFee(5_000_000, 'review-late')).toMatchObject({ fee: 3_000, basis: 'Sch. I, No. 4' });
  });
});

describe('s.35A of the federal Act (15% less or more on suits)', () => {
  it('is flagged on suits only, by value, without changing the figure', () => {
    expect(islamabadCourtFee(2_000, 'plaint').s35A).toBeUndefined();
    expect(islamabadCourtFee(10_000, 'plaint')).toMatchObject({ fee: 475, s35A: 'less' });
    expect(islamabadCourtFee(15_000, 'plaint').s35A).toBe('less');
    expect(islamabadCourtFee(15_001, 'possession-s9').s35A).toBe('more');
    expect(islamabadCourtFee(100_000, 'plaint')).toMatchObject({ fee: 1_425, s35A: 'more' });
    expect(islamabadCourtFee(100_000, 'appeal').s35A).toBeUndefined();
    expect(punjabCourtFee(100_000, 'plaint').s35A).toBeUndefined();
  });
});

describe('Khyber Pakhtunkhwa court fee (Sch. I No. 1 as substituted by the KP Finance Act 2011)', () => {
  it('7.5% of the value, at least Rs 500 and at most Rs 15,000', () => {
    expect(kpCourtFee(100_000, 'plaint')).toMatchObject({ fee: 7_500, capped: false, minimum: false, mayBeExempt: false });
    expect(kpCourtFee(4_000, 'appeal')).toMatchObject({ fee: 500, minimum: true });
    expect(kpCourtFee(5_000_000, 'plaint')).toMatchObject({ fee: 15_000, capped: true });
    expect(kpCourtFee(30_003, 'plaint').fee).toBe(2250.23);
  });
  it('half for a s.9 possession suit and an early review, with the federal numbering', () => {
    expect(kpCourtFee(5_000_000, 'possession-s9')).toMatchObject({ fee: 7_500, basis: 'Sch. I, No. 2' });
    expect(kpCourtFee(5_000_000, 'review-early')).toMatchObject({ fee: 7_500, basis: 'Sch. I, No. 5' });
  });
  it('flags a civil case of up to Rs 25,000, which the 1978 Ordinance frees of court fee', () => {
    expect(kpCourtFee(25_000, 'plaint').mayBeExempt).toBe(true);
    expect(kpCourtFee(25_000, 'appeal').mayBeExempt).toBe(true);
    expect(kpCourtFee(25_001, 'plaint').mayBeExempt).toBe(false);
  });
});
