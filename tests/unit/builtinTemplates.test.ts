import { describe, expect, it } from 'vitest';
import { templates } from '../../src/data/library';
import { fillTemplate, templateMatches } from '../../src/lib/templates';
import { CASE_CATEGORIES } from '../../src/types';

describe('built-in drafting templates', () => {
  it('there are 53, each with its own id and a known area of law', () => {
    expect(templates.length).toBe(53);
    expect(new Set(templates.map((t) => t.id)).size).toBe(templates.length);
    for (const t of templates) expect(CASE_CATEGORIES).toContain(t.category);
  });

  it.each(templates.map((t) => [t.id, t] as const))('%s: every blank has a field and every field is used', (_id, t) => {
    const used = new Set([...t.body.matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g)].map((m) => m[1]));
    const keys = t.fields.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...used].filter((k) => !keys.includes(k))).toEqual([]);
    expect(keys.filter((k) => !used.has(k))).toEqual([]);
    // Filled with nothing, each blank shows its label, never a raw {{key}}.
    expect(fillTemplate(t.body, t.fields, {})).not.toMatch(/\{\{/);
  });

  // CPC Order VI, rules 14 and 15: a plaint and a written statement are signed and verified; Order XXI, rule 11(2): so is an application for execution.
  it.each(['t-declaration', 't-ws', 't-specific-performance', 't-possession-suit', 't-partition-punjab', 't-execution-o21'])('%s ends with a verification for the party to sign', (id) => {
    const body = templates.find((t) => t.id === id)!.body;
    expect(body).toMatch(/\nVERIFICATION\nVerified on oath at [^\n]+true and correct to the best of my knowledge and belief[^\n]+\n\s+Deponent$/);
  });

  it('the execution application, whose items are lettered, is not verified as "paragraphs"', () => {
    const body = templates.find((x) => x.id === 't-execution-o21')!.body;
    expect(body).toContain('that the contents of the above application are true and correct');
    expect(body).not.toContain('paragraphs');
  });

  it.each(['t-declaration', 't-partition-punjab'])('%s states its value for court fee and jurisdiction', (id) => {
    const t = templates.find((x) => x.id === id)!;
    expect(fillTemplate(t.body, t.fields, { amount: '500,000' })).toContain('valued at Rs. 500,000 for the purposes of court fee and jurisdiction');
  });

  it('search matches every word in the title or court, within the chosen area', () => {
    const titles = (q: string, cat: '' | (typeof CASE_CATEGORIES)[number] = '') => templates.filter((t) => templateMatches(t, q, cat)).map((t) => t.id);
    expect(titles('pre-arrest bail')).toEqual(['t-pre-arrest-bail']);
    expect(titles('khula')).toEqual(['t-khula']);
    expect(titles('12(2)')).toEqual(['t-s12-2']);
    expect(titles('BANKING court')).toEqual(['t-firf-suit']);
    expect(titles('', 'Family').length).toBe(5);
    expect(titles('bail', 'Family')).toEqual([]);
    expect(titles('  ')).toHaveLength(53);
  });
});
