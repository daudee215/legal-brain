import { describe, expect, it } from 'vitest';
import { inCuratedLibrary, rowToContribution, sha256Hex, titleKey, uploadPath, validateContribution, type ContributionMeta } from '../../src/lib/cloud/contributions';
import { SHARED_LIBRARY } from '../../src/lib/sharedLibrary';

const meta = (over: Partial<ContributionMeta> = {}): ContributionMeta => ({
  kind: 'judgment',
  title: 'Ali Raza v. The State, Cr. Bail 123/2025',
  issuer: 'Sindh High Court',
  basis: 'publicRecord',
  sourceUrl: '',
  note: '',
  ...over,
});
const pdf = { name: 'order.pdf', size: 1000, type: 'application/pdf' };

describe('library contributions', () => {
  it('normalises titles the same way as the database', () => {
    expect(titleKey('judgment', '  Ali Raza v. The State,  Cr.Bail 123/2025 ')).toBe('judgment:ali raza v the state cr bail 123 2025');
    expect(titleKey('book', 'قانون شہادت')).toBe('book:قانون شہادت');
  });

  it('hashes file bytes as hex SHA-256', async () => {
    expect(await sha256Hex(new Blob(['abc']))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('accepts a complete judgment', () => {
    expect(validateContribution(meta(), pdf)).toEqual([]);
  });

  it('lists every problem', () => {
    expect(validateContribution(meta({ title: 'x', issuer: '', year: 1500, sourceUrl: 'ftp://x' }), null)).toEqual([
      'contrib.err.noFile',
      'contrib.err.title',
      'contrib.err.court',
      'contrib.err.year',
      'contrib.err.url',
    ]);
    expect(validateContribution(meta(), { name: 'a.docx', size: 30 * 1024 * 1024, type: 'application/msword' })).toEqual(['contrib.err.notPdf', 'contrib.err.tooBig']);
  });

  it('asks why a public-domain book is free to share', () => {
    expect(validateContribution(meta({ kind: 'book', basis: 'publicDomain', issuer: '' }), pdf)).toEqual(['contrib.err.explain']);
    expect(validateContribution(meta({ kind: 'book', basis: 'publicDomain', note: 'Published 1880' }), pdf)).toEqual([]);
  });

  it('spots titles already in the curated library', () => {
    expect(inCuratedLibrary(SHARED_LIBRARY[0].title.toUpperCase())).toBe(true);
    expect(inCuratedLibrary('Something nobody has added')).toBe(false);
  });

  it('keeps uploads in the uploader’s own folder', () => {
    expect(uploadPath('u1', 'My Order (final).PDF', 'r')).toMatch(/^u1\/r-.+\.pdf$/);
  });

  it('reads server rows and published-view rows', () => {
    const row = { id: '1', kind: 'statute', title: 'Act', issuer: 'Gov', year: 2001, basis: 'government', source_url: '', note: '', file_path: 'u/x.pdf', file_bytes: '12', status: 'approved', review_note: '', credits: 10, created_at: '2026-11-30T00:00:00Z' };
    expect(rowToContribution(row)).toMatchObject({ kind: 'statute', status: 'approved', credits: 10, fileBytes: 12, year: 2001 });
    expect(rowToContribution({ id: '2', kind: 'book', title: 'B', file_path: 'p', published_at: '2026-11-30' })).toMatchObject({ status: 'approved', basis: 'publicDomain' });
    expect(rowToContribution({ id: '3', kind: 'nope', title: 'B', file_path: 'p' })).toBeNull();
  });
});
