import { describe, expect, it } from 'vitest';
import { bestParagraphs, PASSAGE_CHARS, queryTerms, rankJudgments, rankStatuteSections, retrievePassages, statuteHref } from '../../src/lib/assistantRetrieval';
import type { OfficialJudgment } from '../../src/lib/caselaw';
import { statutes } from '../../src/data/library';

const j = (id: string, title: string, summary: string, extra: Partial<OfficialJudgment> = {}): OfficialJudgment => ({
  id,
  courtId: id.split('-')[0],
  title,
  caseNo: '',
  date: '2023-01-01',
  dateKnown: true,
  judges: [],
  summary,
  tags: [],
  statutesCited: [],
  words: 100,
  source: '',
  file: '',
  ...extra,
});

const INDEX = [
  j('sc-1', 'Ali v. The State', 'Bail granted on the ground of further inquiry under section 497(2) Cr.P.C.', { tags: ['Criminal'] }),
  j('lhc-2', 'Bano v. Akram', 'Suit for maintenance of minors and recovery of dowry articles.', { tags: ['Family'] }),
  j('shc-3', 'Rent Controller case', 'Ejectment of tenant for default in payment of rent.', { tags: ['Rent'] }),
  j('ihc-4', 'Khan v. State', 'Pre-arrest bail refused; mala fide not shown.', { tags: ['Criminal'] }),
];

describe('queryTerms', () => {
  it('drops filler words and keeps section numbers', () => {
    expect(queryTerms('What is the law on bail under section 497?')).toEqual(expect.arrayContaining(['bail', 'section', '497']));
    expect(queryTerms('What is the law on bail?')).not.toContain('the');
  });
  it('maps Urdu legal words to the English the library uses', () => {
    const t = queryTerms('قبل از گرفتاری ضمانت کب ملتی ہے؟');
    expect(t).toEqual(expect.arrayContaining(['bail', 'pre-arrest']));
  });
});

describe('rankJudgments', () => {
  it('puts the best match first and leaves out non-matches', () => {
    const r = rankJudgments(INDEX, queryTerms('bail further inquiry'));
    expect(r[0].id).toBe('sc-1');
    expect(r.map((x) => x.id)).not.toContain('lhc-2');
  });
  it('matches whole words, singular or plural', () => {
    const index = [j('sc-1', 'A v. B', 'The inherent powers of the court.'), j('sc-2', 'Farzand v. State', 'Cookies were recovered.'), j('sc-3', 'C v. D', 'Arrears of rents. Two parties.')];
    expect(rankJudgments(index, ['rent']).map((x) => x.id)).toEqual(['sc-3']);
    expect(rankJudgments(index, ['party']).map((x) => x.id)).toEqual(['sc-3']);
    expect(rankJudgments(index, queryTerms('How do I cook biryani?'))).toEqual([]);
  });
  it('returns at most three judgments, and none for an empty query', () => {
    const many = Array.from({ length: 10 }, (_, i) => j(`sc-${i}`, `Bail case ${i}`, 'bail'));
    expect(rankJudgments(many, ['bail'])).toHaveLength(3);
    expect(rankJudgments(INDEX, [])).toEqual([]);
  });
});

describe('bestParagraphs', () => {
  it('picks the matching paragraphs in reading order and clips them', () => {
    const body = ['Heading of the judgment that says nothing relevant at all here.', 'The petitioner seeks bail on the ground of further inquiry as the case is one of two versions.', 'Unrelated discussion about costs and adjournments in the trial court.', 'Bail is a rule and refusal an exception in offences outside the prohibitory clause.'];
    const s = bestParagraphs(body, ['bail', 'inquiry']);
    expect(s.indexOf('further inquiry')).toBeLessThan(s.indexOf('prohibitory'));
    expect(s).not.toContain('costs');
    expect(bestParagraphs([`bail ${'x'.repeat(5000)}`], ['bail']).length).toBeLessThanOrEqual(PASSAGE_CHARS);
  });

  it('keeps the words that answer the question when they come late in a long paragraph', () => {
    const filler = (n: number) => 'The learned counsel then referred to the facts of the matter at some length. '.repeat(n);
    const facts = `${filler(18)}The suit was dismissed. ${filler(2)}`; // about 1,500 characters, and earlier in the judgment
    const answer = `The suit was filed in time. ${filler(17)}The principle of res judicata bars a second suit between the same parties. ${filler(1)}`;
    const s = bestParagraphs([facts, filler(1), answer], ['explain', 'res', 'judicata', 'suit']);
    expect(s).toContain('The principle of res judicata bars a second suit between the same parties.');
    expect(s).toContain('The suit was dismissed.'); // the second-best paragraph gets what is left, in reading order
    expect(s.indexOf('dismissed')).toBeLessThan(s.indexOf('res judicata'));
    expect(s.length).toBeLessThanOrEqual(PASSAGE_CHARS);
  });

  it('gives one matching paragraph the whole space', () => {
    const p = `${'Facts of the matter are these. '.repeat(40)}Bail is the rule.${' More was said after that.'.repeat(40)}`;
    const s = bestParagraphs([p], ['bail']);
    expect(s).toContain('Bail is the rule.');
    expect(s.length).toBeGreaterThan(800);
    expect(s.length).toBeLessThanOrEqual(PASSAGE_CHARS);
  });
});

describe('statutes', () => {
  it('finds a section by its number and topic, with a link to that section', () => {
    const hits = rankStatuteSections(statutes, queryTerms('bail in non-bailable offence section 497'));
    expect(hits[0].statute.id).toBe('crpc-1898');
    expect(hits[0].section.no).toBe('497');
    expect(statuteHref('crpc-1898', '497')).toBe('/app/laws/crpc-1898/#s-497');
  });

  const found = (q: string) => rankStatuteSections(statutes, queryTerms(q)).map((h) => `${h.statute.id}#${h.section.no}`);
  it.each([
    ['What is the law on rent default?', 'crpc-1898#561-A'], // "inherent"
    ['What is the tax on gift of land?', 'punjab-rent-2009#15'], // "landlord"
    ['Explain res judicata', 'crpc-1898#498'], // "arrest"
    ['Explain res judicata', 'constitution-1973#19A'], // "restrictions"
  ])('does not take letters inside another word for a match: %s', (q, wrong) => {
    expect(found(q)).not.toContain(wrong);
  });
  it('leaves out a section that only shares one common word', () => {
    expect(found('How does this matter proceed?')).toEqual([]);
    expect(found('Which section of the Act?')).toEqual([]);
    expect(found('grounds for khula')).toEqual([]); // "grounds" is also in the bail and eviction sections
  });
  it('one telling word is enough, singular or plural', () => {
    expect(found('Police will not register my FIR')).toContain('crpc-1898#154');
    expect(found('bail')).toContain('crpc-1898#497');
    expect(found('dishonoured cheques')).toEqual(found('dishonoured cheque'));
    expect(found('489-F')).toContain('ppc-1860#489-F');
    expect(found('pre-arrest bail')[0]).toBe('crpc-1898#498');
  });
});

describe('retrievePassages', () => {
  it('builds tagged passages: judgments from their text, then statute summaries marked as summaries', async () => {
    const passages = await retrievePassages('bail on further inquiry section 497', {
      loadIndex: async () => INDEX,
      loadText: async (id) => (id === 'sc-1' ? { id, header: [], body: ['The accused is entitled to bail as the case calls for further inquiry into his guilt.'] } : null),
      statutes,
    });
    expect(passages.length).toBeGreaterThan(0);
    expect(passages.length).toBeLessThanOrEqual(5);
    expect(passages.map((p) => p.tag)).toEqual(passages.map((_, i) => `P${i + 1}`));
    const first = passages[0];
    expect(first).toMatchObject({ kind: 'judgment', id: 'sc-1', href: '/app/case-law/read/?id=sc-1' });
    expect(first.text).toContain('further inquiry into his guilt');
    expect(first.citation).toContain('Ali v. The State');
    const statute = passages.find((p) => p.kind === 'statute');
    expect(statute?.text).toMatch(/^Summary, not the official text/);
    expect(statute?.href).toMatch(/^\/app\/laws\//);
  });
  it('still answers (with no judgments) when the index cannot load', async () => {
    const passages = await retrievePassages('bail', { loadIndex: () => Promise.reject(new Error('offline')), loadText: async () => null, statutes: [] });
    expect(passages).toEqual([]);
  });
});

describe('retrievePassages with meaning-based ranking', () => {
  const src = { loadIndex: async () => INDEX, loadText: async () => null, statutes };

  it('finds judgments for an Urdu question the keyword glossary does not know', async () => {
    // "the landlord told me to vacate the house": no word the Urdu glossary knows, so keywords find nothing
    const q = 'مالک مکان نے گھر خالی کرنے کا کہا';
    const semantic = async (set: 'caselaw' | 'sections') => (set === 'caselaw' ? [{ id: 'shc-3', score: 0.9 }, { id: 'lhc-2', score: 0.5 }] : null);
    const keywordOnly = await retrievePassages(q, src);
    expect(keywordOnly.filter((p) => p.kind === 'judgment')).toEqual([]);
    const passages = await retrievePassages(q, { ...src, semantic });
    expect(passages[0]).toMatchObject({ kind: 'judgment', id: 'shc-3' });
    expect(passages[0].text).toContain('Ejectment of tenant');
  });

  it('blends meaning with keywords: judgments both agree on come first', async () => {
    const semantic = async (set: 'caselaw' | 'sections') => (set === 'caselaw' ? [{ id: 'ihc-4', score: 0.9 }, { id: 'sc-1', score: 0.8 }] : null);
    const passages = await retrievePassages('bail on further inquiry', { ...src, semantic });
    const ids = passages.filter((p) => p.kind === 'judgment').map((p) => p.id);
    expect(ids.slice(0, 2).sort()).toEqual(['ihc-4', 'sc-1']);
  });

  it('uses the section ranking for statute summaries, ignoring unknown ids', async () => {
    const semantic = async (set: 'caselaw' | 'sections') => (set === 'sections' ? [{ id: 'nope#1', score: 0.99 }, { id: 'crpc-1898#154', score: 0.9 }] : null);
    const passages = await retrievePassages('پولیس مقدمہ درج نہیں کر رہی', { ...src, semantic });
    expect(passages.find((p) => p.kind === 'statute')?.id).toBe('crpc-1898#154');
  });

  it('falls back to keywords when Smart search is unavailable or fails', async () => {
    const plain = await retrievePassages('bail on further inquiry', src);
    expect(await retrievePassages('bail on further inquiry', { ...src, semantic: async () => null })).toEqual(plain);
    expect(await retrievePassages('bail on further inquiry', { ...src, semantic: () => Promise.reject(new Error('no wasm')) })).toEqual(plain);
  });
});
