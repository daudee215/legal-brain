import { describe, expect, it } from 'vitest';
import { pageOf } from '../../src/lib/cloud/feedback';
import { FEEDBACK } from '../../src/lib/i18n-feedback';

describe('feedback', () => {
  it('records only the page path, never search words or ids after ? or #', () => {
    expect(pageOf('https://wakeelpropk.com/app/cases/?q=Ali%20Raza#c-12')).toBe('/app/cases/');
    expect(pageOf('not a url')).toBe('');
  });
  it('has Urdu for every string', () => {
    for (const [k, v] of Object.entries(FEEDBACK)) expect(v.ur.trim(), k).not.toBe('');
  });
});
