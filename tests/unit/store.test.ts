import { beforeEach, describe, expect, it, vi } from 'vitest';
import { samplePractice as seed, loadSamplePractice, savedSamplePractice } from '../fixtures/samplePractice';
import { exportBackup, getDb, getMode, importBackup, startFresh, subscribe, uid, updateDb } from '../../src/lib/store';
import { listCases } from '../../src/lib/repo';

beforeEach(() => {
  window.localStorage.clear();
  loadSamplePractice();
});

describe('store', () => {
  it('a fresh device is an empty practice of your own, with the reference library and nothing invented', () => {
    window.localStorage.clear();
    expect(getMode()).toBe('new');
    const db = getDb();
    expect(db.cases).toEqual([]);
    expect(db.clients).toEqual([]);
    expect(db.notifications).toEqual([]);
    expect(db.chamber.name).toBe('My practice');
    expect(db.chamber.members).toEqual([db.me]);
    expect(db.me.role).toBe('senior');
    expect(db.statutes.length).toBeGreaterThan(0);
    expect(db.templates.length).toBeGreaterThan(0);
    expect(db.courts.length).toBeGreaterThan(0);
    expect(getDb()).toBe(db); // same object until something is saved
    expect(window.localStorage.getItem('lb.db.v1')).toBeNull(); // reading saves nothing
  });

  it('the first edit on a fresh device saves it as "mine"', () => {
    window.localStorage.clear();
    updateDb((db) => void db.diary.push({ id: 'x', date: '2026-11-23', authorId: db.me.id, text: 'first note' }));
    expect(getMode()).toBe('mine');
    expect(getDb().diary).toHaveLength(1);
  });

  it('the sample practice fixture loads in the saved format', () => {
    expect(getMode()).toBe('mine');
    expect(getDb().cases).toHaveLength(seed.cases.length);
  });

  it('an edit persists, and repo reads see it', async () => {
    updateDb((db) => {
      db.cases[0].stage = 'Final arguments';
    });
    expect(getMode()).toBe('mine');
    expect(JSON.parse(window.localStorage.getItem('lb.db.v1')!).db.cases[0].stage).toBe('Final arguments');
    expect((await listCases())[0].stage).toBe('Final arguments');
    expect(seed.cases[0].stage).not.toBe('Final arguments'); // fixture never mutated
  });

  it('notifies subscribers on change and stops after unsubscribe', () => {
    const fn = vi.fn();
    const off = subscribe(fn);
    updateDb((db) => void db.diary.push({ id: 'x', date: '2026-11-23', authorId: 'm1', text: 'hi' }));
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    updateDb(() => {});
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('startFresh replaces the practice with an empty one but keeps the reference library', () => {
    startFresh();
    const db = getDb();
    expect(db.cases).toEqual([]);
    expect(db.clients).toEqual([]);
    expect(db.fees).toEqual([]);
    expect(db.chamber.members).toHaveLength(1);
    expect(db.chamber.name).toBe('My practice');
    expect(db.statutes.length).toBeGreaterThan(0);
    expect(db.courts.length).toBeGreaterThan(0);
    expect(getMode()).toBe('mine');
  });

  it('a save from before a law was added still gets that law', () => {
    const old = JSON.parse(savedSamplePractice());
    old.db.statutes = old.db.statutes.filter((x: { id: string }) => x.id === 'crpc-1898');
    window.localStorage.setItem('lb.db.v1', JSON.stringify(old));
    const ids = getDb().statutes.map((x) => x.id);
    expect(ids).toContain('nia-1881');
    expect(ids).toContain('crpc-1898');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('a save from before a template was added still gets that template', () => {
    const old = JSON.parse(savedSamplePractice());
    old.db.templates = old.db.templates.filter((x: { id: string }) => x.id === 't-bail');
    window.localStorage.setItem('lb.db.v1', JSON.stringify(old));
    const ids = getDb().templates.map((x) => x.id);
    expect(ids).toContain('t-khula');
    expect(ids).toContain('t-bail');
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('older saves lose the sample judgments and news they carried', () => {
    const old = JSON.parse(savedSamplePractice());
    old.db.judgments = [{ id: 'j1', title: 'Tariq Bashir v. The State (illustrative)' }];
    old.db.news = [{ id: 'nw1', source: 'Demo News' }];
    window.localStorage.setItem('lb.db.v1', JSON.stringify(old));
    const db = getDb() as unknown as Record<string, unknown>;
    expect(db.judgments).toBeUndefined();
    expect(db.news).toBeUndefined();
    expect(getDb().cases).toHaveLength(seed.cases.length);
  });

  it('backup round-trips and rejects garbage', () => {
    updateDb((db) => void (db.cases[0].stage = 'Evidence'));
    const json = exportBackup();
    loadSamplePractice();
    expect(getDb().cases[0].stage).not.toBe('Evidence');
    importBackup(json);
    expect(getDb().cases[0].stage).toBe('Evidence');
    expect(() => importBackup('{"nope":1}')).toThrow();
  });

  it('survives corrupt storage by showing an empty practice', () => {
    window.localStorage.setItem('lb.db.v1', '{not json');
    expect(getDb().cases).toEqual([]);
    expect(getMode()).toBe('new');
  });

  it('uid makes distinct ids with a prefix', () => {
    const a = uid('case');
    expect(a).toMatch(/^case_/);
    expect(uid('case')).not.toBe(a);
  });
});
