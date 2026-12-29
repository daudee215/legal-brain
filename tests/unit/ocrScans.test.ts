// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { cleanLine, MAX_PAGES, pagesOf } from '../../scripts/ocr-scans.mjs';

const w = (spec: string) =>
  spec.split(' ').map((part) => {
    const [, text, confidence] = part.match(/^(.*)\((\d+)\)$/) ?? [];
    return { text, confidence: Number(confidence) };
  });

describe('OCR lines from scanned judgments', () => {
  it('trims stamp and margin marks from the ends of a line', () => {
    expect(cleanLine(w('Co(11) Haroon(96) Ur(95) Rashid(95) and(97) others(96) oo(0)'))).toBe('Haroon Ur Rashid and others');
    expect(cleanLine(w('|(2) |(85) Co(0) Mr,(93) Rahmat(92) Ullah(96) Khan,(96) Advocate(96) for(96) respondent.(96) :(63) :(53)'))).toBe('Mr, Rahmat Ullah Khan, Advocate for respondent.');
    expect(cleanLine(w('EE(15) a(30) Swat,(96) whereby(96) his(94) appeal(94) was(79) dismissed(79) oo(0)'))).toBe('Swat, whereby his appeal was dismissed');
  });
  it('keeps real short words at the ends, and everything in the middle', () => {
    expect(cleanLine(w('and(45) permanent/mandatory(91) injunction,(96) was(96) maintained.(96) |(85)'))).toBe('and permanent/mandatory injunction, was maintained.');
    expect(cleanLine(w('the(96) suit(40) |(30) house(94) of(42)'))).toBe('the suit | house of');
  });
  it('drops lines with no real word, or read with little confidence', () => {
    expect(cleanLine(w('Co(22) :(8) |(83) oo(4)'))).toBe('');
    expect(cleanLine(w('Hon’ble(30) Mustice(25) Qazi(35)'))).toBe('');
  });
});

describe('long scans', () => {
  /** How many pages of a scan with this many are read. */
  async function read(numPages: number) {
    const page = { getViewport: () => ({ width: 10, height: 10 }), render: () => ({ promise: Promise.resolve() }), cleanup: () => {} };
    const getDocument = () => ({ promise: Promise.resolve({ numPages, getPage: async () => page }), destroy: async () => {} });
    const createCanvas = () => ({ width: 10, height: 10, getContext: () => ({ fillRect: () => {} }), toBuffer: () => 'png' });
    let n = 0;
    for await (const png of pagesOf('package.json', getDocument, createCanvas)) if (png) n++;
    return n;
  }

  it('are read to the last page; one over the limit is cut, and the run says so', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await read(173)).toBe(173); // the longest so far: phc-4230134927724241073
    expect(warn).not.toHaveBeenCalled();
    expect(await read(MAX_PAGES + 1)).toBe(MAX_PAGES);
    expect(warn).toHaveBeenCalledWith(`package.json: only the first ${MAX_PAGES} of ${MAX_PAGES + 1} pages are read`);
    warn.mockRestore();
  });
});

describe('mobile numbers in judgments', () => {
  it('are removed in every common form, and case numbers, years and sums are left alone', async () => {
    const { redactPersonal } = await import('../../scripts/lib/redact.mjs');
    expect(redactPersonal('Cell: 0300-1234567, 03331234567 and +92 345 1234567')).toBe('Cell: [number removed], [number removed] and [number removed]');
    expect(redactPersonal('W.P No. 3012-P of 2023 for Rs. 3,500,000 dated 03.12.2023')).toBe('W.P No. 3012-P of 2023 for Rs. 3,500,000 dated 03.12.2023');
  });
});

describe('case titles from a court listing', () => {
  it('leave out counsel named in brackets and stray spaces, and keep parties named "Advocate"', async () => {
    const { captionOf } = await import('../../scripts/high-court-import.mjs');
    expect(captionOf('Dandot Cement Co.Ltd. (Mr. Muhammd Shoaib Rashid Adv) v.   SECP          (Advocate Ch. Arshad)')).toBe('Dandot Cement Co.Ltd. v. SECP');
    expect(captionOf('The State through Advocate General ICT v. Mustafa Iqbal')).toBe('The State through Advocate General ICT v. Mustafa Iqbal');
    expect(captionOf('Ali (minor) vs. State')).toBe('Ali (minor) v. State');
  });
});
