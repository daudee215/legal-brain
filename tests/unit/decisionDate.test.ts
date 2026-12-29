// @vitest-environment node
import { datesFrom } from '../../scripts/import-gbsac-judgments.mjs';
import { describe, expect, it } from 'vitest';
import { dateDecided, endsOf, filingYear, hearingDate } from '../../scripts/lib/decision-date.mjs';
import { withDate } from '../../scripts/fill-dates.mjs';

const day = (date: string) => ({ date, dateKnown: true });
const year = (y: number) => ({ date: `${y}-01-01`, dateKnown: false });

describe('the date a judgment was decided', () => {
  it('is the date it was announced, not the first date in its last lines', () => {
    expect(dateDecided('Date of hearing: 06.12.2021', 'the sale deed dated 12.5.1995 is restored. Judge Judge Announced in open Court on 30.12.2021 at Islamabad Judge', 2014)).toEqual(day('2021-12-30'));
    expect(dateDecided('Date of hearing 10.02.2015', 'Bench-I ISLAMABAD J. 10.02.2015 NOT APPROVED *Hashmi* J. Announced in open Court on 11.08.2015 J.', 2007)).toEqual(day('2015-08-11'));
    expect(dateDecided('Date of Hearing: 12.12.2019', 'Judge ANNOUNCED IN Chambers At ISLAMABAD on_24.06.2021_______ Judge', 2018)).toEqual(day('2021-06-24'));
  });
  it('or the one it is signed with, in figures or words, not the date of the order under appeal', () => {
    expect(dateDecided('', 'The order dated 17.06.2019 is set aside. Bench-I Islamabad 03.01.2022 APPROVED FOR REPORTING', 2021)).toEqual(day('2022-01-03'));
    expect(dateDecided('', 'the judgment of the High Court dated 25.06.2018. Islamabad, the 18th of November, 2020 Approved', 2018)).toEqual(day('2020-11-18'));
    expect(dateDecided('Date of hearing: 11.4.2011', 'J. Islamabad, April 11, 2011 APPROVED FOR REPORTING', 2010)).toEqual(day('2011-04-11'));
    expect(dateDecided('Date of Hearing: 23.08.2023', 'fixed for hearing at 02:00 PM on 24.08.2023. Sd/- Judge Islamabad 23.08.2023 Rashid', 2023)).toEqual(day('2023-08-23'));
  });
  it('gives the year alone when no day can be right', () => {
    // announced on a day left blank; signed before it was heard; only the order under appeal has a date
    expect(dateDecided('Date of Hearing: 03.01.2019', 'CHIEF JUSTICE Announced in open Court on __________ at __________ Approved', 2018)).toEqual(year(2019));
    expect(dateDecided('Date of hearing: 25.07.2016', 'Judge Islamabad the, 25th July 2015. Not approved for reporting.', 2016)).toEqual(year(2016));
    expect(dateDecided('', 'and set aside the judgment of the Peshawar High Court dated 17.07.2018.', 2020)).toEqual(year(2020));
    expect(dateDecided('', 'no date here', 0)).toEqual({ date: '', dateKnown: false });
  });
  it('takes the hearing date only when the ending bears it out', () => {
    expect(dateDecided('Date of hearing: 09.05.2022', 'The above are the reasons of our short order of even date.', 2020)).toEqual(day('2022-05-09'));
    expect(dateDecided('Date of hearing: 27.09.2022', 'is set aside. ISLAMABAD, THE 271h of September, 2022 Approved', 2021)).toEqual(day('2022-09-27'));
    expect(dateDecided('Date of hearing: 13.12.2022', 'set at liberty. Judge Judge APPROVED FOR REPORTING Islamabad .02.2023', 2021)).toEqual(year(2023));
    expect(hearingDate('Dates of hearing: 21, 22, 28.02.2017 and 01.03.2017 JUDGMENT')).toBe('2017-03-01');
  });
  it('reads a hearing date the scan broke up, or one printed after the list of counsel', () => {
    expect(hearingDate('Date of hearing: 18.11,2021 JUDGMENT')).toBe('2021-11-18');
    expect(hearingDate('Date of hearing: 12.052022')).toBe('2022-05-12');
    expect(hearingDate(`Date of Hearing: For the petitioner: ${'Mr. A B, ASC. '.repeat(12)}31.03.2022. (Judgment Reserved) JUDGMENT`)).toBe('2022-03-31');
  });
  it('trusts the judgment’s own number over a file name with the year wrong', () => {
    // sc-c-m-a-2134-2017 is C.M.A. No. 2134 of 2007, decided in 2012
    expect(filingYear({ file: 'C.M.A.2134_2017.pdf', id: 'sc-c-m-a-2134-2017', caseNo: 'C.M.A. No. 2134 of 2007' })).toBe(2007);
    expect(filingYear({ file: 'c.p._2551_2025.pdf', id: 'sc-c-p-2551-2025', caseNo: 'C.P. No. 2551 of 2025' })).toBe(2025);
  });
  it('reads the filing year from the file name or the id', () => {
    expect(filingYear({ file: 'c.p._2551_2025.pdf', id: 'sc-c-p-2551-2025' })).toBe(2025);
    expect(filingYear({ file: '', id: 'sc-c-a-653-2014-v2' })).toBe(2014);
    expect(filingYear({ file: '', id: 'sc-nan' })).toBe(0);
  });
  it('corrects a stored row, and keeps the court list’s date when the text gives none', () => {
    const text = { header: ['Date of hearing: 14.11.2025'], body: ['Leave refused.', 'Islamabad 14.11.2025'] };
    const row = { id: 'sc-c-p-2551-2025', date: '2026-11-14', dateKnown: true, source: 'https://www.scp.gov.pk/Judgments/x.pdf', title: 'A v. B' };
    expect(withDate(row, text)).toEqual({ ...row, date: '2025-11-14' });
    const blank = { header: ['Date of hearing: 21.10.2026'], body: ['Dismissed.', 'Announced in open court at _____ on _____'] };
    const listed = { ...row, date: '2026-12-18' };
    expect(withDate(listed, blank)).toBe(listed);
    expect(endsOf(['A'], ['B', 'C'])[1]).toBe('B C');
  });
});

describe('Gilgit-Baltistan: the date of the judgment, not of the order under appeal', () => {
  it('skips the order under appeal where the cover page wraps before "ORDER DATED"', () => {
    // gbsac-16206351089997303051, gbsac-13974926585136995210, gbsac-13269925615830859069
    expect(datesFrom(['AGAINST THE IMPUGNED', 'ORDER DATED 29-04-2013 PASSED BY THE SINGLE', 'Date of Hearing: 17-06-2014.'])).toEqual({ date: '2014-01-01', dateKnown: false });
    expect(datesFrom(['AGAINST THE IMPUGNED', 'ORDER DATED 15-3-2010 PASSED BY THE HON’BLE DIVISION', 'ORDER DATED: - 08-4-2010.'])).toEqual({ date: '2010-04-08', dateKnown: true });
    expect(datesFrom(['BY SETTING ASIDE THE IMPUGNED JUDGMENT/', 'ORDER DATED 15.10.2014 OF LEARNED CHIEF', 'DATE OF HEARING: - 22-09-2015.', 'Announced on: - 08.10.2015.'])).toEqual({ date: '2015-10-08', dateKnown: true });
  });
  it('an order made on the way, before the hearing, gives only the year of the hearing', () => {
    // gbsac-8818657640723599402
    expect(datesFrom(['Date of Hearing 05-10-2010', 'Order dated 03-05-2010 “Mr. Ata Ullah Baig, Director, is present.”'])).toEqual({ date: '2010-01-01', dateKnown: false });
  });
  it('reads the court’s own order date as before', () => {
    expect(datesFrom(['Date of hearing: 11-05-2011', 'Order dated 12-05-2011', 'JUDGE'])).toEqual({ date: '2011-05-12', dateKnown: true });
    expect(datesFrom(['Date of hearing: 11-05-2011'])).toEqual({ date: '2011-01-01', dateKnown: false });
    expect(datesFrom(['Announced on 12.05.2011'])).toEqual({ date: '2011-05-12', dateKnown: true });
    for (const label of ['Date of Judgment', 'Date of announcement of judgment', 'Date of detailed order']) expect(datesFrom(['Date of hearing: 11-05-2011', `${label}: 16-05-2011`]), label).toEqual({ date: '2011-05-16', dateKnown: true });
    expect(datesFrom(['Order Dated 24.03.2011 The petitioner while facing trial moved the learned Chief Court for bail.'])).toEqual({ date: '2011-03-24', dateKnown: true });
    expect(datesFrom(['Heard and dismissed.'])).toEqual({ date: '', dateKnown: false });
  });
});
