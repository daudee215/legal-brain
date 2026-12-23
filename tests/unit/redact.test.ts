import { describe, expect, it } from 'vitest';
import { redactLines, redactPersonal } from '../../scripts/lib/redact.mjs';

const X = '[number removed]';

describe('removing personal numbers from judgments', () => {
  it('removes identity card numbers however the court wrote them', () => {
    for (const text of ['71501-9945084-9', '71501- 9945084-9', '17301- 91363335', '101-54-532837']) {
      expect(redactPersonal(`accused ${text} present`)).toBe(`accused ${X} present`);
    }
    expect(redactPersonal('CNIC No.4240119076569')).toBe(`CNIC No.${X}`);
  });

  it('removes a number broken over two lines', () => {
    expect(redactLines(['holding CNIC 71501-', '9945084-9 of Gilgit'])).toEqual([`holding CNIC ${X}`, 'of Gilgit']);
  });

  it('leaves case numbers, dates and sums alone', () => {
    const text = 'W.P No. 3012-P of 2023, FIR No. 454/2020 dated 21.9.2020 for Rs. 3,500,000 (PLD 2016 SC 808)';
    expect(redactPersonal(text)).toBe(text);
  });
});
