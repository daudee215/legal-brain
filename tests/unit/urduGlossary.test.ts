// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { statutes } from '../../src/data/library';
import { queryTerms, rankStatuteSections } from '../../src/lib/assistantRetrieval';
import { URDU_GLOSSARY, urduToEnglish } from '../../src/lib/urduGlossary';

describe('Urdu legal words to English', () => {
  it('match whole words, not letters inside another word', () => {
    // کورٹ (court), رپورٹ (report) and پاسپورٹ (passport) end in the letters of رٹ (writ)
    for (const q of ['سپریم کورٹ', 'کورٹ فیس', 'میڈیکل رپورٹ', 'پاسپورٹ', 'زنانہ', 'چیکنگ', 'ٹیکسی', 'آئینہ']) expect(urduToEnglish(q), q).toEqual([]);
    expect(urduToEnglish('ہائی کورٹ میں رٹ پٹیشن')).toEqual(['writ', '199']);
    expect(urduToEnglish('فیملی کورٹ میں خلع کا دعویٰ')).toEqual(['khula']);
  });

  it('every listed form is found', () => {
    for (const [forms, en] of URDU_GLOSSARY) for (const f of forms.split('|')) expect(urduToEnglish(`یہ ${f} ہے`), f).toEqual(expect.arrayContaining(en));
  });

  it('still know the usual endings', () => {
    const same: [string, string][] = [
      ['ملزمہ', 'accused'], ['ملزمان', 'accused'], ['ملزموں', 'accused'], ['گواہوں', 'witness'], ['گواہان', 'witness'], ['گواہی', 'witness'],
      ['زمینوں', 'land'], ['زمینیں', 'land'], ['اپیلیں', 'appeal'], ['ضمانتیں', 'bail'], ['ضمانتی', 'bail'], ['چوریاں', 'theft'], ['عورتوں', 'woman'],
      ['آئینی', 'constitution'], ['پنشنرز', 'pension'], ['ٹیکسوں', 'tax'], ['اغواء', 'abduction'], ['کرایہ داری', 'tenant'],
    ];
    for (const [ur, en] of same) expect(urduToEnglish(ur), ur).toContain(en);
  });

  it('review is review and revision is revision, with or without the vowel marks', () => {
    for (const q of ['نظرِ ثانی', 'نظر ثانی', 'نظرثانی']) expect(urduToEnglish(q), q).toEqual(['review']);
    expect(urduToEnglish('فوجداری نگرانی')).toEqual(['revision']);
    expect(urduToEnglish('نگرانیاں')).toEqual(['revision']);
  });

  it('a question that names a court is not sent to Article 199', () => {
    const found = rankStatuteSections(statutes, queryTerms('ہائی کورٹ میں ضمانت')).map((x) => `${x.statute.title} s.${x.section.no}`);
    expect(found.join(' | ')).not.toMatch(/s\.(199|154)\b/);
    expect(found.join(' | ')).toMatch(/s\.49[78]/);
  });
});
