// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { fixDigits, fixHeadings, leftoverHeading, splitSections } from '../../scripts/build-key-statutes.mjs';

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
