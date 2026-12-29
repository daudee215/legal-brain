import { describe, expect, it } from 'vitest';
import { conflictCheck, splitTitle, tokens } from '../../src/lib/conflicts';
import { samplePractice as seed } from '../fixtures/samplePractice';

describe('conflict check helpers', () => {
  it('tokenises and drops honorifics and company suffixes', () => {
    expect(tokens('Mst. Rukhsana')).toEqual(['rukhsana']);
    expect(tokens('M/s Pak Agro Industries (Pvt) Ltd')).toEqual(['pak', 'agro', 'industries']);
  });
  it('splits titles on v. / vs / versus and drops trailing descriptors', () => {
    expect(splitTitle('Fatima Bibi v. Kamran Ali (Maintenance)')).toEqual(['Fatima Bibi', 'Kamran Ali']);
    expect(splitTitle('A vs B')).toEqual(['A', 'B']);
    expect(splitTitle('A versus B')).toEqual(['A', 'B']);
  });
  it('splits on V/S, hyphenated Vs and the Urdu بنام, but not on a hyphen beside a bare v', () => {
    for (const t of ['A V/S B', 'A v/s. B', 'A V / S B', 'A-Vs-B', 'A - V/S - B', 'A Vs. B', 'A – vs – B']) expect(splitTitle(t), t).toEqual(['A', 'B']);
    expect(splitTitle('علی رضا بنام بلال خان')).toEqual(['علی رضا', 'بلال خان']);
    expect(splitTitle('Plot 12-V-3 Gulberg')).toEqual(['Plot 12-V-3 Gulberg']);
  });
});

describe('conflictCheck', () => {
  it('finds an existing client and their cases, case-insensitively', () => {
    const r = conflictCheck('muhammad usman', seed);
    expect(r.clients.map((c) => c.client.id)).toEqual(['c1']);
    expect(r.clients[0].cases.length).toBeGreaterThan(0);
  });

  it('flags a name that appears against our client', () => {
    const r = conflictCheck('Kamran Ali', seed);
    expect(r.clients).toHaveLength(0);
    const hit = r.parties.find((p) => p.case.id === 'k2')!;
    expect(hit).toMatchObject({ side: 'respondent', opposing: true });
  });

  it('ignores Mst. in the query and the title', () => {
    const r = conflictCheck('Mst Rukhsana', seed);
    expect(r.parties.some((p) => p.case.id === 'k11' && p.side === 'respondent')).toBe(true);
  });

  it('matches company names without (Pvt) Ltd', () => {
    const r = conflictCheck('Zahid Traders (Pvt) Ltd', seed);
    const sides = r.parties.map((p) => `${p.case.id}:${p.side}`);
    expect(sides).toContain('k3:petitioner');
    expect(sides).toContain('k10:respondent');
  });

  it('finds the other side however the title separates the parties', () => {
    const ours = { ...seed.clients[0], id: 'x1', name: 'Akram Shah', caseIds: ['kx'] };
    for (const title of ['Akram Shah V/S Tariq Mehmood', 'Akram Shah v/s. Tariq Mehmood', 'Akram Shah-Vs-Tariq Mehmood', 'Akram Shah بنام Tariq Mehmood']) {
      const r = conflictCheck('Tariq Mehmood', { clients: [ours], cases: [{ ...seed.cases[0], id: 'kx', title, clientId: 'x1' }] });
      expect(r.parties, title).toHaveLength(1);
      expect(r.parties[0], title).toMatchObject({ side: 'respondent', opposing: true, party: 'Tariq Mehmood' });
    }
  });

  it('a title with no "v." is still searched, and the side is said to be unknown', () => {
    const ours = { ...seed.clients[0], id: 'x1', name: 'Akram Shah', caseIds: ['kx'] };
    const db = { clients: [ours], cases: [{ ...seed.cases[0], id: 'kx', title: 'In re: Estate of Tariq Mehmood', clientId: 'x1' }] };
    const r = conflictCheck('Tariq Mehmood', db);
    expect(r.parties).toHaveLength(1);
    expect(r.parties[0]).toMatchObject({ side: 'unknown', opposing: false, party: 'In re: Estate of Tariq Mehmood' });
    // no client on it, so no screen can call it "same side as our client": nobody knows which side the name is on
    expect(r.parties[0].ourClient).toBeUndefined();
  });

  it('a third name in the title is searched too', () => {
    const ours = { ...seed.clients[0], id: 'x1', name: 'Akram Shah', caseIds: ['kx'] };
    const r = conflictCheck('Tariq Mehmood', { clients: [ours], cases: [{ ...seed.cases[0], id: 'kx', title: 'Akram Shah v. The State V/S Tariq Mehmood', clientId: 'x1' }] });
    expect(r.parties).toHaveLength(1);
    expect(r.parties[0]).toMatchObject({ side: 'respondent', opposing: true });
  });

  it("our own client's name in their own undivided title is not a second match", () => {
    const ours = { ...seed.clients[0], id: 'x1', name: 'Tariq Mehmood', caseIds: ['kx'] };
    const r = conflictCheck('Tariq Mehmood', { clients: [ours], cases: [{ ...seed.cases[0], id: 'kx', title: 'Estate of Tariq Mehmood', clientId: 'x1' }] });
    expect(r.clients).toHaveLength(1);
    expect(r.parties).toEqual([]);
  });

  it('returns nothing for an empty or noise-only query', () => {
    expect(conflictCheck('  ', seed)).toEqual({ clients: [], parties: [] });
    expect(conflictCheck('Mst. v.', seed)).toEqual({ clients: [], parties: [] });
  });
});
