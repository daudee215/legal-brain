import { describe, expect, it } from 'vitest';
import { templates } from '../../src/data/library';
import { fillTemplate, templateMatches } from '../../src/lib/templates';
import { CASE_CATEGORIES } from '../../src/types';

describe('built-in drafting templates', () => {
  it('there are 40, each with its own id and a known area of law', () => {
    expect(templates.length).toBe(40);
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

  it('search matches every word in the title or court, within the chosen area', () => {
    const titles = (q: string, cat: '' | (typeof CASE_CATEGORIES)[number] = '') => templates.filter((t) => templateMatches(t, q, cat)).map((t) => t.id);
    expect(titles('pre-arrest bail')).toEqual(['t-pre-arrest-bail']);
    expect(titles('khula')).toEqual(['t-khula']);
    expect(titles('12(2)')).toEqual(['t-s12-2']);
    expect(titles('BANKING court')).toEqual(['t-firf-suit']);
    expect(titles('', 'Family').length).toBe(4);
    expect(titles('bail', 'Family')).toEqual([]);
    expect(titles('  ')).toHaveLength(40);
  });
});
