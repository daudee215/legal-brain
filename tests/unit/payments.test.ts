import { describe, expect, it } from 'vitest';
import { priceFor, rupees } from '../../src/lib/cloud/payments';

const info = { prices: { solo: 1500, chamber: 4000 }, payTo: 'Easypaisa 0300', terms: { '1': 0, '6': 5, '12': 15 } };

describe('plan prices (same sum as public.plan_price)', () => {
  it('multiplies the monthly price and takes off the term discount', () => {
    expect(priceFor(info, 'solo', 1)).toBe(1500);
    expect(priceFor(info, 'solo', 6)).toBe(8550);
    expect(priceFor(info, 'chamber', 12)).toBe(40800);
  });

  it('is null for a plan or term not on sale', () => {
    expect(priceFor(info, 'firm', 1)).toBeNull();
    expect(priceFor(info, 'solo', 3)).toBeNull();
    expect(priceFor(null, 'solo', 1)).toBeNull();
  });

  it('writes rupees the Pakistani way', () => {
    expect(rupees(40800)).toMatch(/^Rs 40,800$/);
  });
});
