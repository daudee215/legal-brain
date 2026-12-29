import { describe, expect, it } from 'vitest';
import { redactLines, redactPersonal, redactRow } from '../../scripts/lib/redact.mjs';

const X = '[number removed]';

describe('removing personal numbers from judgments', () => {
  it('removes identity card numbers however the court wrote them', () => {
    for (const text of ['71501-1234567-1', '71501- 1234567-1', '17301- 12345678', '173011-123456-1', '101-54-123456']) {
      expect(redactPersonal(`accused ${text} present`)).toBe(`accused ${X} present`);
    }
    for (const label of ['CNIC No.', 'CINC No ', 'Driving Licence No. ']) expect(redactPersonal(`${label}4240112345671`)).toBe(label + X);
    expect(redactPersonal('his driving licence No. 5312 dated 12.11.2004')).toBe('his driving licence No. 5312 dated 12.11.2004');
  });

  it('removes a number broken over two lines', () => {
    expect(redactLines(['holding CNIC 71501-', '1234567-1 of Gilgit'])).toEqual([`holding CNIC ${X}`, 'of Gilgit']);
  });

  it('leaves case numbers, dates and sums alone', () => {
    const text = 'W.P No. 3012-P of 2023, FIR No. 454/2020 dated 21.9.2020 for Rs. 3,500,000 (PLD 2016 SC 808)';
    expect(redactPersonal(text)).toBe(text);
  });
});

describe('phone and passport numbers', () => {
  it('removes a mobile number however it is spaced, with or without the plus', () => {
    for (const text of ['0320- 1234567', '0300 123 4567', '0300-123-4567', '923001234567', '+92 300 1234567', '0300-1234567']) {
      expect(redactPersonal(`called from ${text} at night`)).toBe(`called from ${X} at night`);
    }
  });
  it('removes a mobile number run into a word or broken by the scan, and leaves a longer number', () => {
    expect(redactPersonal('Cell No0300-1234567 in use')).toBe(`Cell No${X} in use`);
    expect(redactPersonal('number 0335-8 123456 was')).toBe(`number ${X} was`);
    expect(redactPersonal('Meter No. 9903001234567890')).toBe('Meter No. 9903001234567890');
  });
  it('removes an identity card number that starts the next line', () => {
    expect(redactLines(['bearing CNIC No.', '3 5 2 0 1 1 2 3 4 5 6 7 8 resident of Lahore'])).toEqual(['bearing CNIC No.', `${X} resident of Lahore`]);
    expect(redactLines(['the plot No.', '1234567890123 of'])).toEqual(['the plot No.', '1234567890123 of']);
  });
  it('removes a passport number where the text says it is one, and the same number further on', () => {
    expect(redactPersonal('holding Passport No. HE-1234567 dated 08.06.2016')).toBe(`holding Passport No. ${X} dated 08.06.2016`);
    expect(redactPersonal('your passport No. E123456 and AB1234567; the said E123456')).toBe(`your passport No. ${X} and ${X}; the said ${X}`);
    for (const text of ['Cheque No. A 0012345 was dishonoured', 'the passport issued in 2016 under section 8', 'Form No. K0410123 for a passport']) expect(redactPersonal(text)).toBe(text);
  });
  it('cleans the row in the public list, and marks it', () => {
    const row = { id: 'x', title: 'A (0300 123 4567) v. B', caseNo: 'W.P. 1/2020', summary: 'The applicant, holding CNIC No. 41201-1234567-1, seeks bail.' };
    expect(redactRow(row)).toEqual({ id: 'x', title: `A (${X}) v. B`, caseNo: 'W.P. 1/2020', summary: `The applicant, holding CNIC No. ${X}, seeks bail.`, redacted: true });
    const clean = { id: 'y', title: 'A v. B', caseNo: '', summary: '' };
    expect(redactRow(clean)).toEqual(clean);
    expect(redactRow(clean, true)).toEqual({ ...clean, redacted: true });
  });
});
