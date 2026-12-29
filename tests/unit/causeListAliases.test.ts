import { describe, expect, it } from 'vitest';
import { matchEntries, parseCaseNo, sameCaseNo } from '../../src/lib/causeList';

const same = (a: string, b: string) => sameCaseNo(parseCaseNo(a), parseCaseNo(b));

/** [what a lawyer typed, what the court's list says] — wordings from the Karachi district court lists of 30-Nov-2026. */
const MATCHES: [string, string][] = [
  // bail
  ['Cr. Bail 4948/2026', 'Criminal Bail Application 4948/2026'],
  ['Crl. Bail No. 4948 of 2026', 'Criminal Bail Application 4948/2026'],
  ['B.A. 4948/2026', 'Criminal Bail Application 4948/2026'],
  ['Bail Appl. 4948/2026', 'Criminal Bail Application 4948/2026'],
  ['Bail 4948/2026', 'Bail Application in Case 4948/2026'],
  ['Cr.B.A. 4948/2026', 'Criminal Bail Application 4948/2026'],
  ['Bail Cancellation 12/2026', 'Cancellation of Bail Appl 12/2026'],
  // Lahore / Islamabad bail petitions are "Crl. Misc. …-B", Peshawar's "Cr.M(BA)"
  ['Bail Petition 4521/2026', 'Crl. Misc. 4521-B/2026'],
  ['B.A. 4521-B/2026', 'Crl. Misc. No. 4521-B of 2026'],
  ['Bail Application 88/2026', 'Cr.M(BA) 88/2026'],
  ['Crl. Misc. 88/2026', 'Cr.M(BA) 88/2026'],
  // criminal miscellaneous
  ['Crl. Misc 310/2026', 'Criminal Misc. Application 310/2026'],
  ['Cr. Misc. Appl. 310/2026', 'Criminal Misc. Application 310/2026'],
  // 22-A petitions
  ['Cr. Petition 22-A 555/2026', 'Criminal Petition U/S 22-A 555/2026'],
  ['Crl. P. u/s 22-A 555/2026', 'Criminal Petition U/S 22-A 555/2026'],
  ['22-A Petition 555/2026', 'Criminal Petition U/S 22-A 555/2026'],
  ['Criminal Petition 555/2026', 'Criminal Petition U/S 22-A 555/2026'],
  // sessions and criminal cases listed under the law charged
  ['Sessions Case 1201/2025', 'PPC 1201/2025'],
  ['S.C. No. 1201 of 2025', 'PPC 1201/2025'],
  ['Cr. Case 77/2026', 'PPC 77/2026'],
  ['Spl. Case 1751-A/2024', 'Special Case Narcotics 1751-A/2024'],
  ['Arms Case 1472/2025', 'Sindh Arms ACT, 2013 1472/2025'],
  // civil side
  ['Suit 640/2026', 'Ist Class Civil Suit 640/2026'],
  ['Suit 640/2026', 'Suit (Received from HC) 640/2026'],
  ['Suit 38/2026', 'Summary Suit 38/2026'],
  ['C.S. 640/2026', 'IIIrd Class Civil Suit 640/2026'],
  ['C.M.A. 19/2026', 'Civil Misc. Application 19/2026'],
  ['CMA 19/2026', 'Civil Misc. Application In Case 19/2026'],
  ['C.M.A. 4/2026', 'Civil Misc. Appeal 4/2026'],
  ['Execution 42/2026', 'Civil Execution 42/2026'],
  ['Ex. App. 12/2026', 'Summary Execution 12/2026'],
  ['Transfer Application 7/2026', 'Civil Transfer Application 7/2026'],
  ['SMA 39/2026', 'S.M.A 39/2026'],
  ['Succession Application 13/2026', 'SMA (Received from HC) 13/2026'],
  ['FRA 20/2026', 'First Rent Appeal (F.R.A.) 20/2026'],
  ['Rent 8/2026', 'Rent Case 8/2026'],
  ['R.C. No. 8 of 2026', 'Rent Case 8/2026'],
  ['Rent Execution 2/2026', 'Rent Execution 2/2026'],
  // family side
  ['F.S. 11/2026', 'Family Suit 11/2026'],
  ['Family Execution 15/2026', 'Family Execution 15/2026'],
  ['Execution 15/2026', 'Family Execution 15/2026'],
  ['G&W 10/2026', 'G&W Case 10/2026'],
  ['G & W No. 10 of 2026', 'Guardian & Wards Application 10/2026'],
  ['Guardian and Wards 10/2026', 'G&W Case 10/2026'],
  ['G&W Appeal 1/2026', 'G&W Appeal 1/2026'],
  ['Family Appeal 12/2026', 'Family Appeal 12/2026'],
  // other criminal types
  ['Direct Complaint 2/2026', 'Direct Complaint 2/2026'],
  ['Complaint 2/2026', 'Private Complaint 2/2026'],
  ['Habeas Corpus Petition 2/2026', 'Habeas Corpus 2/2026'],
  ['Illegal Dispossession 6/2026', 'Illegal Dispossesion Act 6/2026'],
  ['Cr. Revision 5/2026', 'Criminal Revision Application 5/2026'],
  // Supreme Court: criminal leave petitions, jail petitions and reviews
  ['Crl. P. 123/2026', 'Crl.P.L.A. 123/2026'],
  ['Criminal Petition 123/2026', 'Crl.P.L.A. 123/2026'],
  ['Cr. P. 123/2026', 'Crl.P.L.A. 123/2026'],
  ['Jail Petition 45/2026', 'J.P. 45/2026'],
  ['Civil Review Petition 5/2026', 'C.R.P. 5/2026'],
  ['Criminal Review Petition 5/2026', 'Crl.R.P. 5/2026'],
  // Lahore writes a note in brackets after the type
  ['Crl. Org. 52638/2020', 'Criminal Original (Writ) 52638/2020'],
  ['Crl. Org. 52638/2020', 'Criminal Original 52638/2020'],
  ['ITR 56255/2023', 'ITR (Income Tax Reference) 56255/2023'],
  ['I.T.R. 48/2013', 'Income Tax Reference 48/2013'],
  ['STR 63880/2023', 'STR (Sales Tax Reference) 63880/2023'],
  ['ICA 77563/2017', 'I.C.A (Civil) 77563/2017'],
  ['COC 12/2026', 'Contempt of Court 12/2026'],
  // types the table does not know still match when both sides write them the same way
  ['Murder Trial 15/2026', 'Murder Trial 15/2026'],
];

/** Pairs that must stay apart: a different type, number or year. */
const APART: [string, string][] = [
  // the number and year must still agree
  ['Cr. Bail 4948/2026', 'Criminal Bail Application 4949/2026'],
  ['Cr. Bail 4948/2026', 'Criminal Bail Application 4948/2025'],
  ['G&W 10/2026', 'G&W Case 100/2026'],
  ['Rent 8/2026', 'Rent Case 8/2025'],
  ['PPC 1201/2025', 'PPC 1201/2026'],
  ['Spl. Case 1751-A/2024', 'Special Case Narcotics 1751-B/2024'],
  // Karachi numbers these in separate series
  ['Crl. Misc. 4948/2026', 'Criminal Bail Application 4948/2026'],
  ['Cr. Bail 310/2026', 'Criminal Misc. Application 310/2026'],
  ['Cr. Bail 12/2026', 'Cancellation of Bail Appl 12/2026'],
  ['Civil Suit 38/2026', 'Summary Suit 38/2026'],
  ['Summary Suit 38/2026', 'Commercial- Suit 38/2026'],
  ['F.S. 11/2026', 'Ist Class Civil Suit 11/2026'],
  ['Family Suit 11/2026', 'Family Execution 11/2026'],
  ['Family Execution 15/2026', 'Civil Execution 15/2026'],
  ['Rent Case 8/2026', 'First Rent Appeal (F.R.A.) 8/2026'],
  ['Rent 2/2026', 'Rent Execution 2/2026'],
  ['G&W 1/2026', 'G&W Appeal 1/2026'],
  ['Family Appeal 12/2026', 'Civil Appeal 12/2026'],
  ['Sessions Case 77/2026', 'Cr. Case 77/2026'],
  ['Sessions Case 30/2026', 'Special Case Narcotics 30/2026'],
  ['Sessions Case 70/2026', 'Sindh Arms ACT, 2013 70/2026'],
  ['Cr. Petition 22-A 555/2026', 'Criminal Bail Application 555/2026'],
  ['Civil Misc. Application 4/2026', 'Civil Misc. Appeal 4/2026'],
  ['S.M.A 39/2026', 'Suit 39/2026'],
  ['Civil Transfer Application 7/2026', 'Civil Appeal 7/2026'],
  ['Direct Complaint 2/2026', 'Murder Trial 2/2026'],
  ['Murder Trial 15/2026', 'Hudood Trial 15/2026'],
  // short aliases only count as whole words: "Misc." is not "S.C.", "Lamba" is not "B.A."
  ['Misc. 1201/2025', 'PPC 1201/2025'],
  ['Lamba 4948/2026', 'Criminal Bail Application 4948/2026'],
  // civil and criminal reviews are separate series, and neither is a rent petition or a criminal petition
  ['C.R.P. 5/2026', 'Crl.R.P. 5/2026'],
  ['C.R.P. 5/2026', 'Rent Petition 5/2026'],
  ['C.R.P. 5/2026', 'Crl.P.L.A. 5/2026'],
  ['C.P.L.A. 5/2026', 'Crl.P.L.A. 5/2026'],
  ['Crl. Appeal 45/2026', 'J.P. 45/2026'],
  // where the court puts the type itself in brackets, the bracket still decides
  ['Bail Cancellation 88/2026', 'Cr.M(BA) 88/2026'],
  // the existing families keep apart
  ['W.P. 30112/2026', 'Criminal Bail Application 30112/2026'],
  ['C.P. 902/2026', 'Criminal Petition U/S 22-A 902/2026'],
];

describe('case-type aliases', () => {
  it.each(MATCHES)('%s matches %s', (typed, listed) => {
    expect(same(typed, listed)).toBe(true);
    expect(same(listed, typed)).toBe(true);
  });

  it.each(APART)('%s stays apart from %s', (typed, listed) => {
    expect(same(typed, listed)).toBe(false);
    expect(same(listed, typed)).toBe(false);
  });

  it('reads the families of the Karachi wordings', () => {
    expect(parseCaseNo('Criminal Petition U/S 22-A 555/2026')).toMatchObject({ family: 'crpet22a', number: '555', year: '2026' });
    expect(parseCaseNo('PPC 1201/2025')?.families).toEqual(['sessionscase', 'criminalcase']);
    expect(parseCaseNo('G&W Case 10/2026')?.family).toBe('guardianpetition');
    expect(parseCaseNo('Crl. Misc. 4521-B/2026')?.families).toEqual(['crlmisc', 'bail']);
    expect(parseCaseNo('Crl. Misc. 4521/2026')?.families).toEqual(['crlmisc']);
  });

  it('finds a lawyer’s shorthand in a Karachi district list split into entries', () => {
    const entries = [
      { courtRoom: '1', srNo: 1, caseNo: 'Criminal Bail Application 4948/2026', title: 'Applicant 1 v. The State' },
      { courtRoom: '1', srNo: 2, caseNo: 'Criminal Petition U/S 22-A 555/2026', title: 'Petitioner 2 v. SHO' },
      { courtRoom: '1', srNo: 3, caseNo: 'PPC 1201/2025', title: 'The State v. Accused 3' },
      { courtRoom: '2', srNo: 1, caseNo: 'G&W Case 10/2026', title: 'Mother 4 v. Father 4' },
      { courtRoom: '2', srNo: 2, caseNo: 'Rent Case 8/2026', title: 'Landlord 5 v. Tenant 5' },
    ];
    const cases = [
      { id: 'a', caseNo: 'Cr. B.A. 4948/2026', title: 'Someone Else v. State' },
      { id: 'b', caseNo: 'Cr.P. 22-A 555/2026', title: 'Another v. SHO' },
      { id: 'c', caseNo: 'S.C. 1201/2025', title: 'State v. Third' },
      { id: 'd', caseNo: 'G&W 10/2026', title: 'Fourth v. Fifth' },
      { id: 'e', caseNo: 'Rent 8/2025', title: 'Nobody v. Noone' },
      { id: 'f', caseNo: 'Crl. Misc. 4948/2026', title: 'Nobody v. Noone' },
    ];
    const hits = matchEntries(entries, cases);
    const by = (id: string) => hits.find((h) => h.caseId === id);
    expect(by('a')).toMatchObject({ kind: 'matched', courtRoom: '1', srNo: 1 });
    expect(by('b')).toMatchObject({ kind: 'matched', courtRoom: '1', srNo: 2 });
    expect(by('c')).toMatchObject({ kind: 'matched', courtRoom: '1', srNo: 3 });
    expect(by('d')).toMatchObject({ kind: 'matched', courtRoom: '2', srNo: 1 });
    expect(by('e')).toBeUndefined(); // wrong year
    expect(by('f')).toBeUndefined(); // a criminal miscellaneous application is not a bail application
  });
});

describe('two-digit years', () => {
  const same = (a: string, b: string) => sameCaseNo(parseCaseNo(a), parseCaseNo(b));
  it('reads "/26" after a known case type as 2026', () => {
    expect(same('WP 20185/26', 'Writ Petition 20185/2026')).toBe(true);
    expect(same('Crl. Rev. 35173/21', 'Crl. Revision 35173/2021')).toBe(true);
    expect(same('Crl. Misc. 1234-B/26', 'Crl. Misc. 1234-B/2026')).toBe(true);
    expect(parseCaseNo('C.R. 15/98')?.year).toBe('1998');
  });
  it('ignores short years after unknown words and inside dates', () => {
    expect(parseCaseNo('under section 302/34 PPC')).toBeNull();
    expect(parseCaseNo('hearing on 12/10/2026')?.year).toBe('2026');
    expect(same('WP 20185/25', 'Writ Petition 20185/2026')).toBe(false);
  });
});
