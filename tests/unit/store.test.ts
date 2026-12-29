import { beforeEach, describe, expect, it, vi } from 'vitest';
import { samplePractice as seed, loadSamplePractice, savedSamplePractice } from '../fixtures/samplePractice';
import { damagedSave, dropDamagedSave, exportBackup, getDb, getMode, importBackup, startFresh, subscribe, uid, updateDb } from '../../src/lib/store';
import { hearingsOn, listDiary, snapshot } from '../../src/lib/repo';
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
    window.localStorage.setItem('lb.draft.v1.local.t-bail', 'typed');
    window.localStorage.setItem('lb.lang', 'ur');
    startFresh();
    // What was typed on the Drafting pages goes too; how the app is set up stays.
    expect(window.localStorage.getItem('lb.draft.v1.local.t-bail')).toBeNull();
    expect(window.localStorage.getItem('lb.lang')).toBe('ur');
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

  it('a backup without lists that came later still opens, with every page working', async () => {
    const x = JSON.parse(exportBackup());
    for (const k of ['diary', 'docs', 'notifications', 'causeList', 'books', 'tasks', 'me']) delete x.db[k];
    delete x.db.chamber.members;
    delete x.db.cases[0].hearings;
    importBackup(JSON.stringify(x));
    expect(getDb().cases).toHaveLength(seed.cases.length);
    expect(getDb().me.role).toBe('senior');
    await expect(Promise.all([snapshot(), hearingsOn('2026-12-28'), listDiary()])).resolves.toBeTruthy();
  });

  it.each<[string, (db: Record<string, unknown>) => void]>([
    ['an empty case', (db) => (db.cases as unknown[]).push(null)],
    ['a case that is only text', (db) => (db.cases as unknown[]).push('Khan v State')],
    ['a case without a title', (db) => delete (db.cases as { title?: string }[])[0].title],
    ['fees that are not a list', (db) => (db.fees = { a: 1 })],
    ['a diary with an empty entry', (db) => (db.diary as unknown[]).push(null)],
    ['hearings that are not a list', (db) => ((db.cases as { hearings: unknown }[])[0].hearings = 'none')],
  ])('refuses a damaged backup (%s) and leaves the practice alone', (_, spoil) => {
    const before = window.localStorage.getItem('lb.db.v1');
    const x = JSON.parse(exportBackup());
    spoil(x.db);
    expect(() => importBackup(JSON.stringify(x))).toThrow(/damaged/);
    expect(window.localStorage.getItem('lb.db.v1')).toBe(before);
  });

  it('survives corrupt storage by showing an empty practice, and keeps the damaged save when something new is written', () => {
    const damaged = window.localStorage.getItem('lb.db.v1')!.slice(0, -3);
    window.localStorage.setItem('lb.db.v1', damaged);
    expect(getDb().cases).toEqual([]);
    expect(getMode()).toBe('new');
    expect(damagedSave()).toBe(damaged);
    updateDb((db) => void db.diary.push({ id: 'd-new', date: '2026-12-28', authorId: 'me', text: 'After the damage' }));
    updateDb((db) => void (db.diary[0].text = 'And again'));
    expect(getDb().diary.map((d) => d.text)).toEqual(['And again']);
    expect(damagedSave()).toBe(damaged);
    dropDamagedSave();
    expect(damagedSave()).toBeNull();
    expect(getDb().diary).toHaveLength(1);
  });

  it('writes nothing over a damaged save when there is no room to keep it', () => {
    const damaged = window.localStorage.getItem('lb.db.v1')!.slice(0, -3);
    window.localStorage.setItem('lb.db.v1', damaged);
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      expect(() => updateDb((db) => void (db.chamber.name = 'New'))).toThrow(/cannot be read/);
    } finally {
      full.mockRestore();
    }
    expect(window.localStorage.getItem('lb.db.v1')).toBe(damaged);
    dropDamagedSave();
    updateDb((db) => void (db.chamber.name = 'New'));
    expect(getDb().chamber.name).toBe('New');
  });

  it('uid makes distinct ids with a prefix', () => {
    const a = uid('case');
    expect(a).toMatch(/^case_/);
    expect(uid('case')).not.toBe(a);
  });
});
