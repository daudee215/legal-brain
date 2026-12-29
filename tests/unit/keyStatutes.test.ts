// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { dropFootnotes, fixDigits, fixHeadings, leftoverHeading, splitSchedules, splitSections } from '../../scripts/build-key-statutes.mjs';

const pdf = [
  '1. Short title', '2. Definitions', '3. Bail', '4. [Repealed]',
  '1. Short title. This Code may be called the Test Code.',
  'Page 1 of 9',
  '2. Definitions. In this Code,',
  '(a) "Court" means a court;',
  '1. In the Punjab 26-12-1975',
  '[3. Bail. (1) A person may be released',
  'on bail.',
  'Ins. by Act 1 of 2005, s. 2.',
  '4. [Repealed] Rep. by Ord. VII of 1979.',
  'THE FIRST SCHEDULE',
  'ORDER I',
  'PARTIES TO SUITS',
  '1. Who may be joined as plaintiffs. All persons may be joined in one suit as plaintiffs.',
  '2. Power of Court to order separate trials. Where it appears to the Court that any joinder may embarrass.',
];

describe('key statute section splitter', () => {
  const s = splitSections(pdf);
  it('finds every section in order, including bracketed inserted ones', () => {
    expect(s.filter((x) => /^\d/.test(x.no)).map((x) => x.no)).toEqual(['1', '2', '3', '4']);
  });
  it('keeps numbered lists inside a section and drops page furniture and amendment notes', () => {
    expect(s[1].text).toContain('(a) "Court" means a court;');
    expect(s[1].text).toContain('1. In the Punjab');
    expect(s.map((x) => x.text).join(' ')).not.toMatch(/Page 1 of 9|Ins\. by Act/);
    expect(s[2].text).toBe('(1) A person may be released on bail.');
  });
  it('splits the schedule into Orders with their rules as paragraphs', () => {
    const o = s.find((x) => x.no === 'O. I');
    expect(o?.title).toBe('Parties To Suits');
    expect(o?.text.split('\n')).toHaveLength(2);
  });
});

describe('headings the contents page words differently, or the PDF misprints', () => {
  const law = [
    '1. Short title', '2. Power to High Court to confirm sentence', '3. Issues of process', '4. Cognizance and trial of offences', '5. Appeal in case of acquittal', '6. Saving',
    '1. Short title. This Code may be called the Test Code.',
    '2. Power of High Court to confirm sentence. In any case submitted, the High Court may confirm it.',
    '3. Issus of process. (1) If there is sufficient ground, a summons shall issue.',
    '[4. Power of the',
    '[Secretary]].– (1) The Secretary may specify prohibited bores.',
    '[5. Appeal in case of acquittal. The Provincial Government may direct an appeal.',
    '6. Saving. Nothing here affects any other law.',
  ];
  const s = splitSections(fixDigits(law));
  const get = (no: string) => s.find((x) => x.no === no);
  it('reads "l" for "1" in a misprinted heading number, but leaves real letters alone', () => {
    expect(fixDigits(['[4l7. Appeal in case of acquittal.', 'l31G. When presentment excused', '175I. Retiring age', '337O. Wali'])).toEqual([
      '[417. Appeal in case of acquittal.', '131G. When presentment excused', '175I. Retiring age', '337O. Wali',
    ]);
  });
  it('finds a section worded differently, between its neighbours, and drops the repeated heading', () => {
    expect(s.map((x) => x.no)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(get('2')).toMatchObject({ title: 'Power to High Court to confirm sentence', text: 'In any case submitted, the High Court may confirm it.' });
    expect(get('3')?.text).toBe('(1) If there is sufficient ground, a summons shall issue.');
  });
  it('takes the body heading when the contents title is unrelated (a contents-page error)', () => {
    expect(get('4')?.title).toBe('Power of the Secretary');
    expect(get('4')?.text).toBe('(1) The Secretary may specify prohibited bores.');
  });
});

describe('odd heading forms, headings left in the text, and chapter lines', () => {
  it('puts misprinted heading numbers in the usual form', () => {
    expect(fixHeadings(['[245-A. Procedure', '462 I. Abstraction', '[3DD . Directorate', '[185, Appellate jurisdiction', '{187. Issue', '*59. Mortgage', '[ 478. Trade mark'])).toEqual([
      '[245A. Procedure', '462I. Abstraction', '[3DD. Directorate', '[185. Appellate jurisdiction', '[187. Issue', '[59. Mortgage', '[478. Trade mark',
    ]);
    // Ordinary text is left alone: a year, a sum, a list number.
    expect(fixHeadings(['1973, the Code', '20,001 to 50,000', '12 months imprisonment'])).toEqual(['1973, the Code', '20,001 to 50,000', '12 months imprisonment']);
  });
  it('drops a heading still at the start of the text and keeps its fuller wording as the title', () => {
    expect(leftoverHeading('Term of office of Provincial Police Officer and Head of a Federal Law', 'Term of office of Provincial Police Officer and Head of a Federal Law Enforcement Agency.—(1) The term is three years.')).toEqual({
      title: 'Term of office of Provincial Police Officer and Head of a Federal Law Enforcement Agency',
      text: '(1) The term is three years.',
    });
    expect(leftoverHeading('Posting of Provincial Police Officer and Head of Federal Law', 'Enforcement Agency.—(1) The Provincial Government shall post him.')).toEqual({
      title: 'Posting of Provincial Police Officer and Head of Federal Law Enforcement Agency',
      text: '(1) The Provincial Government shall post him.',
    });
    // A sentence, an Explanation, or an omitted section is left as it is.
    const keep = (title: string, text: string) => expect(leftoverHeading(title, text)).toEqual({ title, text });
    keep('Bail', 'The Court may grant bail.—(1) Where the accused');
    keep('Definitions', 'Explanation.—A person includes a company.');
    keep('[Omitted]', 'Old heading.—Text of the omitted section.');
  });
  it('drops chapter headings but not a sentence that starts with "Chapter"', () => {
    const law = ['1. Short title', '2. Application of Chapter', '3. Saving', '4. Repeal', '1. Short title. This Act may be called the Test Act.', 'CHAPTER II', '2. Application of Chapter. Save as otherwise provided, the provisions of this', 'Chapter shall apply to all arbitrations.', 'Chapter III', 'Part IV.—One year', '3. Saving. Nothing here affects any other law.', '4. Repeal. The old Act is repealed.'];
    expect(splitSections(law).find((x) => x.no === '2')?.text).toBe('Save as otherwise provided, the provisions of this Chapter shall apply to all arbitrations.');
  });
  it('finds a heading printed with no dot only when its title matches the contents', () => {
    const law = ['1. Short title', '2. Valuation of immovable property', '3A. Removal of Chairperson and members', '4. Repeal', '1. Short title. This Act may be called the Test Act.', '[2 Valuation of immovable property.—(1) Where an instrument relates to land.', '3 Members shall meet monthly.', '(3A) Removal of Chairperson and members.', '(1) The Government may remove a member.', '4. Repeal. The old Act is repealed.'];
    const s = splitSections(law);
    expect(s.find((x) => x.no === '2')?.text).toBe('(1) Where an instrument relates to land. 3 Members shall meet monthly.');
    expect(s.find((x) => x.no === '3A')?.text).toBe('(1) The Government may remove a member.');
  });
});

describe('old wording and sections the contents page misses', () => {
  const title = '1. Short title. This Act may be called the Test Act.';
  it('does not take a section’s old wording, quoted in a note, for the section', () => {
    const law = [
      '1. Short title', '2. Appeals', '3. Reference to High Court', '4. Repeal', title,
      '2. Appeals. An appeal lies to the Tribunal within sixty days.',
      'The original section 3 read as follows:',
      '3. Reference to High Court.- (1) Within ninety days of the order.',
      '[3. Reference to High Court.- (1) Within thirty days of the order.',
      '4. Repeal. The old Act is repealed.',
    ];
    expect(splitSections(law).find((x) => x.no === '3')?.text).toBe('(1) Within thirty days of the order.');
  });
  it('drops the footnotes of a law that quotes its old wording at the foot of the page, but keeps a table in small type', () => {
    const page = (n: number, ...lines: [string, number][]) => lines.map(([t, size]) => [t, size, n]);
    const lines = [
      ...page(1, ['[133. Reference to High Court.— (1) Within', 10], ['sixty days.', 10], ['1', 7], ['Section 133 substituted by the Finance Act, 2024. The original section read as follows:', 8]),
      ...page(2, ['(2) The reference shall be in the form.', 10], ['“133. Reference to High Court.— (1) Within ninety days of the communication of the order of the Tribunal', 8], ['2', 7], ['Words inserted by the Finance Act, 2025.', 8]),
      ...page(3, ['182. Offences and penalties.— (1) As in the table:', 10], ['Where any person fails to', 8], ['Rs. 5,000', 8], ['3', 7], ['Table substituted by the Finance Act, 2022.', 8]),
      ...page(4, ['THE FIRST SCHEDULE', 12], ['Rates of tax', 8]),
    ];
    expect(dropFootnotes('income-tax-2001', lines)).toEqual([
      '[133. Reference to High Court.— (1) Within', 'sixty days.', '(2) The reference shall be in the form.',
      '182. Offences and penalties.— (1) As in the table:', 'Where any person fails to', 'Rs. 5,000', 'THE FIRST SCHEDULE', 'Rates of tax',
    ]);
    expect(dropFootnotes('crpc-1898', lines)).toHaveLength(lines.length); // every other law is read as before
  });
  it('gives a section of its own to a heading that ran on under the section before', () => {
    const law = [
      '1. Short title', '2. Mischief', '440 Mischief committed after preparation', '5. Interest 6 Rate of interest', '7. Repeal', title,
      '2. Mischief. Whoever commits mischief shall be punished.',
      '4. No person shall be appointed as a Judge unless he is qualified.',
      '5. Interest. Interest runs from one year.',
      '6. Rate of interest. The rate shall be four per cent.',
      '7. Repeal. The old Act is repealed.',
    ];
    const s = splitSections(law);
    expect(s.map((x) => x.no)).toEqual(['1', '2', '4', '5', '6', '7']);
    expect(s[2]).toEqual({ no: '4', title: 'No person shall be appointed as a Judge unless…', text: 'No person shall be appointed as a Judge unless he is qualified.' });
    expect(s[3]).toEqual({ no: '5', title: 'Interest', text: 'Interest runs from one year.' });
    expect(s[4]).toEqual({ no: '6', title: 'Rate of interest', text: 'The rate shall be four per cent.' });
  });
  it('leaves the same number twice, and a numbered list, where they are', () => {
    const law = ['1. Short title', '2. Rates', '9. Repeal', '10. Saving', title, '2. Rates. The rates are for:', '3. Cars.', '3. Lorries.', '9. Repeal. The old Act is repealed.', '1. The first Act.', '10. Saving. Nothing here affects any other law.'];
    expect(splitSections(law).map((x) => x.no)).toEqual(['1', '2', '9', '10']);
  });
  it('lists a section the contents page says was omitted, with no text', () => {
    const law = ['1. Short title', '2. Rates', '3. Omitted by the Finance Act, 2021', '4. Repeal', title, '2. Rates. As follows.', '4. Repeal. The old Act is repealed.'];
    expect(splitSections(law)[2]).toEqual({ no: '3', title: 'Omitted by the Finance Act, 2021', text: '' });
  });
  it('reads inserted sections printed with a quote mark, a second bracket or no dot, and leaves sub-sections alone', () => {
    expect(fixHeadings(['["21-A. All appeals', '["22". Final order', '[“23.A No suit', '[23.B (1) Notwithstanding', '[5 (1) When the', '[5-A Notwithstanding', '[4AB] Subject to', '[(14A. Provision of', '[(45A). Monitoring by electronic means.– (1) Subject', '[232', '3', '[Disqualification on'])).toEqual([
      '[21A. All appeals', '[22. Final order', '[23A. No suit', '[23B. (1) Notwithstanding', '[5. (1) When the', '[5A. Notwithstanding', '[4AB. Subject to', '[14A. Provision of', '[45A. Monitoring by electronic means.– (1) Subject', '[232.', '3', '[Disqualification on',
    ]);
    expect(fixHeadings(['[(3A). If, at any stage', '[302', 'Punishment'])).toEqual(['[(3A). If, at any stage', '[302', 'Punishment']);
  });
  it('splits an inserted schedule whose heading is not in capitals, and keeps an omitted one', () => {
    const text = 'Words long enough to be the text of a schedule and not a divider.';
    expect(splitSchedules(['THE FIRST SCHEDULE', '[***]', 'THE SECOND SCHEDULE', 'LISTS', text, '[The Third Schedule', '[See section 114C]', text]).map((s) => [s.no, s.title])).toEqual([
      ['Sch. 1', 'Schedule 1: [omitted]'], ['Sch. 2', 'Schedule 2: Lists'], ['Sch. 3', 'Schedule 3: [see Section 114c]'],
    ]);
    expect(splitSchedules(['THE FIRST SCHEDULE', 'LISTS', text, 'Fifth Schedule', text])).toHaveLength(1);
  });
  it('splits a schedule in amendment brackets, and those after the ninth', () => {
    const text = 'Rules for the computation of the profits and gains of a banking company, as follows.';
    expect(splitSchedules(['THE SIXTH SCHEDULE', 'PROVIDENT FUNDS', text, '[THE SEVENTH SCHEDULE]', 'BANKS', text, '["THE TENTH SCHEDULE', 'LISTS', text, 'THE THIRTEENTH SCHEDULE', 'BODIES', text]).map((x) => x.no)).toEqual(['Sch. 6', 'Sch. 7', 'Sch. 10', 'Sch. 13']);
  });
});
