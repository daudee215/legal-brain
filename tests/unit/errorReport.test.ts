import { describe, expect, it } from 'vitest';
import { buildReport, isNoise, pageOf, scrub } from '../../src/lib/errorReport';

describe('error reports', () => {
  it('masks emails, phone numbers, CNICs, long numbers and tokens', () => {
    const s = scrub('client ali.khan@gmail.com 0300-1234567 +923001234567 35202-1234567-1 case 1234567 eyJhbGciOi.eyJzdWIiOi.sig');
    expect(s).not.toMatch(/ali\.khan|1234567|eyJ/);
    expect(s).toContain('[email]');
    expect(s).toContain('[phone]');
    expect(s).toContain('[cnic]');
    expect(s).toContain('[token]');
  });

  it('keeps the path but drops the query, where status links carry their secret', () => {
    expect(pageOf('https://wakeelpropk.com/status/?t=abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG')).toBe('/status/');
    expect(pageOf('https://wakeelpropk.com/app/cases/x/#notes')).toBe('/app/cases/x/');
    expect(pageOf('not a url')).toBe('');
  });

  it('builds a short report from any thrown value', () => {
    const r = buildReport(new TypeError('x is undefined'), 'https://wakeelpropk.com/app/?q=secret', 'UA');
    expect(r.page).toBe('/app/');
    expect(r.message).toBe('x is undefined');
    expect(r.stack).toContain('TypeError');
    expect(buildReport('plain', 'https://a.b/', 'UA').message).toBe('plain');
    expect(buildReport('m'.repeat(900), 'https://a.b/', 'UA').message).toHaveLength(500);
  });

  it('ignores errors that are not ours to fix', () => {
    const base = { page: '/', stack: '', agent: '', release: '' };
    expect(isNoise({ ...base, message: 'Script error.' })).toBe(true);
    expect(isNoise({ ...base, message: 'TypeError: Failed to fetch' })).toBe(true);
    expect(isNoise({ ...base, message: 'boom', stack: 'at chrome-extension://abc/x.js' })).toBe(true);
    expect(isNoise({ ...base, message: 'Cannot read properties of undefined' })).toBe(false);
  });
});
