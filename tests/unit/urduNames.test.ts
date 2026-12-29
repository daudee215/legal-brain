import { describe, expect, it } from 'vitest';
import { templates } from '../../src/data/library';
import { FROM_UR, REMEDY_UR, TEMPLATE_UR } from '../../src/data/urduNames';
import { REMEDIES } from '../../src/lib/limitation';
import { templateMatches } from '../../src/lib/templates';

const URDU = /[؀-ۿ]/;

describe('Urdu names', () => {
  it('every built-in template has one, and none is left over', () => {
    expect(Object.keys(TEMPLATE_UR).sort()).toEqual(templates.map((t) => t.id).sort());
    for (const [id, name] of Object.entries(TEMPLATE_UR)) expect(name, id).toMatch(URDU);
  });
  it('every limitation remedy has one, and none is left over', () => {
    expect(Object.keys(REMEDY_UR).sort()).toEqual(REMEDIES.map((r) => r.id).sort());
    for (const [id, name] of Object.entries(REMEDY_UR)) expect(name, id).toMatch(URDU);
  });
  it('every start event of a period has one, and none is left over', () => {
    expect(Object.keys(FROM_UR).sort()).toEqual([...new Set(REMEDIES.map((r) => r.from))].sort());
    for (const [from, name] of Object.entries(FROM_UR)) expect(name, from).toMatch(URDU);
  });
  it('a template is found by its Urdu name as well as its English one', () => {
    const find = (q: string) => templates.filter((t) => templateMatches(t, q, '')).map((t) => t.id);
    expect(find('خلع')).toEqual(['t-khula']);
    expect(find('حق مہر')).toEqual(['t-dower']);
    expect(find('ضمانت قبل از گرفتاری')).toEqual(['t-pre-arrest-bail']);
    expect(find('pre-arrest bail')).toEqual(['t-pre-arrest-bail']);
  });
});
