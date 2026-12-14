// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { fixDigits, splitSections } from '../../scripts/build-key-statutes.mjs';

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
