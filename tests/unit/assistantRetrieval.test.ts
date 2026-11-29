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
});

describe('statutes', () => {
  it('finds a section by its number and topic, with a link to that section', () => {
    const hits = rankStatuteSections(statutes, queryTerms('bail in non-bailable offence section 497'));
    expect(hits[0].statute.id).toBe('crpc-1898');
    expect(hits[0].section.no).toBe('497');
    expect(statuteHref('crpc-1898', '497')).toBe('/app/laws/crpc-1898/#s-497');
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
