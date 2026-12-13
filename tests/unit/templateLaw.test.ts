// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { templates } from '../../src/data/library';
import { TEMPLATE_LAW } from '../../src/data/templateLaw';
import { FULL_TEXT_IDS } from '../../src/lib/keySections';

const full = (id: string) => JSON.parse(readFileSync(`public/statutes/full/${id}.json`, 'utf8')) as { sections: { no: string; title: string }[] };

describe('the law each template rests on', () => {
  it('every provision is in the official full text, with its exact title', () => {
    for (const [tid, list] of Object.entries(TEMPLATE_LAW)) {
      for (const [law, no, title] of list) {
        expect(FULL_TEXT_IDS, `${tid}: ${law}`).toContain(law);
        expect(full(law).sections.find((s) => s.no === no)?.title, `${tid}: ${law} ${no}`).toBe(title);
      }
    }
  });
  it('names only real templates, and covers every template that cites a section in its title', () => {
    const ids = new Set(templates.map((t) => t.id));
    for (const tid of Object.keys(TEMPLATE_LAW)) expect(ids.has(tid), tid).toBe(true);
    for (const t of templates) if (/\bu\/ss?\b|\bOrder [XVIL]+\b|\bArticle \d/.test(t.title)) expect(TEMPLATE_LAW[t.id], t.id).toBeTruthy();
  });
});
