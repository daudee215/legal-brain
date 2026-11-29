import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { splitDb, composeDb } from '../../src/lib/cloud/split';
import { addTemplate, deleteTemplate, updateTemplate } from '../../src/lib/mutations';
import { overlayPrivate, sharedHoldsPrivate, splitPrivate, emptyPrivate, cleanPrivate } from '../../src/lib/privateSplit';
import { dataChangeProblem } from '../../src/lib/roleGuard';
import { getDb } from '../../src/lib/store';
import { findTemplate, listAllTemplates, templateHref } from '../../src/lib/templates';
import {
  e2eTemplatesBackend,
  loadPublished,
  publishTemplate,
  publishedState,
  rowToTemplate,
  setTemplatesBackend,
  templateToRow,
  unpublishTemplate,
  type TemplatesBackend,
} from '../../src/lib/cloud/sharedTemplates';
import type { DraftTemplate } from '../../src/types';
import { buildSamplePractice, loadSamplePractice } from '../fixtures/samplePractice';

const body = 'IN THE {{court}}\n{{petitioner}} v. State\nGrounds: {{grounds}}';
const fields = [
  { key: 'court', label: 'Court', type: 'text' as const },
  { key: 'petitioner', label: 'Petitioner', type: 'text' as const },
  { key: 'grounds', label: 'Grounds', type: 'textarea' as const },
];

beforeEach(() => {
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
});

describe('own templates: add, edit, delete', () => {
  it('addTemplate saves a template for this practice, owned by me, with fields matching the body', () => {
    const t = addTemplate({ title: '  My bail petition ', category: 'Criminal', court: 'Sessions Court', fields: [...fields, { key: 'unused', label: 'X', type: 'text' }], body: body + ' {{extra}}' });
    const saved = getDb().userTemplates!.find((x) => x.id === t.id)!;
    expect(saved.title).toBe('My bail petition');
    expect(saved.ownerId).toBe(getDb().me.id);
    expect(saved.fields.map((f) => f.key)).toEqual(['court', 'petitioner', 'grounds', 'extra']);
    expect(saved.fields[3]).toEqual({ key: 'extra', label: 'extra', type: 'text' });
    expect(saved.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(saved.private).toBeUndefined();
    // The built-in templates are untouched.
    expect(getDb().templates.some((x) => x.id === t.id)).toBe(false);
  });

  it('rejects a template with no title, no text or a bad category, and changes nothing', () => {
    expect(() => addTemplate({ title: ' ', category: 'Civil', court: '', fields, body })).toThrow(/title/);
    expect(() => addTemplate({ title: 'X', category: 'Civil', court: '', fields, body: '  ' })).toThrow(/empty/);
    expect(() => addTemplate({ title: 'X', category: 'Nope' as never, court: '', fields, body })).toThrow(/category/);
    expect(getDb().userTemplates).toEqual([]);
  });

  it('updateTemplate changes details, text and sharing; deleteTemplate removes it', () => {
    const t = addTemplate({ title: 'A', category: 'Civil', court: '', fields, body, private: true });
    expect(getDb().userTemplates![0].private).toBe(true);
    updateTemplate(t.id, { title: 'B', court: 'High Court', body: 'Only {{court}}', private: false });
    const u = getDb().userTemplates![0];
    expect(u).toMatchObject({ title: 'B', court: 'High Court', body: 'Only {{court}}' });
    expect(u.fields).toEqual([fields[0]]);
    expect(u.private).toBeUndefined();
    expect(() => updateTemplate(t.id, { title: '' })).toThrow(/title/);
    expect(getDb().userTemplates![0].title).toBe('B');
    deleteTemplate(t.id);
    expect(getDb().userTemplates).toEqual([]);
  });

  it('built-in templates stay read-only', () => {
    expect(() => updateTemplate('t-bail', { title: 'Mine now' })).toThrow(/Built-in templates cannot be changed/);
    expect(() => deleteTemplate('t-bail')).toThrow(/Built-in templates cannot be removed/);
    expect(getDb().templates.find((x) => x.id === 't-bail')!.title).not.toBe('Mine now');
  });
});

describe('own templates in a chamber', () => {
  const tpl = (id: string, extra: Partial<DraftTemplate> = {}): DraftTemplate => ({ id, title: id, category: 'Civil', court: '', fields, body, ownerId: 'm1', ...extra });

  it('are synced with the chamber data (and back)', () => {
    const db = { ...buildSamplePractice(), userTemplates: [tpl('u1')] };
    const { data } = splitDb(db);
    expect(data.userTemplates).toEqual([tpl('u1')]);
    expect(composeDb({ chamber: db.chamber, me: db.me, data, billing: null }).userTemplates).toEqual([tpl('u1')]);
  });

  it('a private template goes only to its maker’s private part, and is shown again from there', () => {
    const db = { ...buildSamplePractice(), userTemplates: [tpl('shared1'), tpl('mine1', { private: true })] };
    const { shared, priv } = splitPrivate(db, { meId: 'm1', booksPrivate: false });
    expect(shared.userTemplates!.map((x) => x.id)).toEqual(['shared1']);
    expect(JSON.stringify(splitDb(shared))).not.toContain('mine1');
    expect(priv.userTemplates.map((x) => x.id)).toEqual(['mine1']);
    expect(overlayPrivate(shared, priv).userTemplates!.map((x) => x.id)).toEqual(['shared1', 'mine1']);
    expect(sharedHoldsPrivate(db, emptyPrivate(), { meId: 'm1', booksPrivate: false })).toBe(true);
    expect(cleanPrivate({ userTemplates: [tpl('x')] }).userTemplates).toHaveLength(1);
  });

  it('juniors may change the chamber’s templates by default; clerks may not', () => {
    const saved = { userTemplates: [] as unknown[] };
    const next = { userTemplates: [tpl('u1')] };
    expect(dataChangeProblem('junior', saved, next)).toBeNull();
    expect(dataChangeProblem('clerk', saved, next)).toBe('userTemplates');
    expect(dataChangeProblem('senior', saved, next)).toBeNull();
  });
});

describe('the template list', () => {
  const mk = (id: string, extra: Partial<DraftTemplate> = {}): DraftTemplate => ({ id, title: id, category: 'Civil', court: '', fields: [], body: 'x', ...extra });
  const db = { templates: [mk('t-bail')], userTemplates: [mk('u-old', { ownerId: 'me', updatedAt: '2026-01-01' }), mk('u-new', { ownerId: 'other', updatedAt: '2026-02-01' })], me: { id: 'me', name: '', email: '', role: 'senior' as const } };

  it('lists built-in, published and own templates, each with its source; an own template that is also published shows once', () => {
    const rows = listAllTemplates(db, [mk('p1'), mk('u-old'), mk('t-bail')]);
    expect(rows.map((r) => [r.t.id, r.source, r.published])).toEqual([
      ['t-bail', 'builtin', false],
      ['p1', 'published', true],
      ['u-new', 'chamber', false],
      ['u-old', 'mine', true],
    ]);
    expect(findTemplate(db, [], 'u-new')?.source).toBe('chamber');
    expect(templateHref(rows[0])).toBe('/app/drafting/t-bail/');
    expect(templateHref(rows[1])).toBe('/app/drafting/use/?id=p1');
  });
});

describe('published templates (Wakeel Pro admins)', () => {
  afterEach(() => setTemplatesBackend(null));

  it('rowToTemplate keeps only a well-formed template; templateToRow sends no owner or sharing flag', () => {
    expect(rowToTemplate({ id: 'a', title: 'T', category: 'Weird', court: null, fields: [{ key: 'k', type: 'bogus' }, 'x', null], body: 'b {{k}}', updated_at: '2026-01-01' })).toEqual({
      id: 'a',
      title: 'T',
      category: 'Civil',
      court: '',
      fields: [{ key: 'k', label: 'k', type: 'text' }],
      body: 'b {{k}}',
      updatedAt: '2026-01-01',
    });
    expect(rowToTemplate({ id: 'a', title: 'T', body: '' })).toBeNull();
    expect(rowToTemplate(null)).toBeNull();
    const row = templateToRow({ id: 'a', title: 'T', category: 'Civil', court: '', fields, body, ownerId: 'm1', private: true, updatedAt: 'x' });
    expect(Object.keys(row).sort()).toEqual(['body', 'category', 'court', 'fields', 'id', 'title']);
  });

  it('loads the list and the admin flag; any failure means an empty list and no admin', async () => {
    const broken: TemplatesBackend = {
      list: () => Promise.reject(new Error('relation "shared_templates" does not exist')),
      isAdmin: () => Promise.reject(new Error('offline')),
      publish: vi.fn(),
      unpublish: vi.fn(),
    };
    setTemplatesBackend(broken);
    await loadPublished(true);
    expect(publishedState()).toEqual({ list: [], admin: false, loaded: true });
  });

  it('an admin can publish and take down; a non-admin is refused', async () => {
    setTemplatesBackend(e2eTemplatesBackend(true));
    const t: DraftTemplate = { id: 'tpl1', title: 'Shared bail', category: 'Criminal', court: '', fields, body };
    await publishTemplate(t);
    expect(publishedState()).toMatchObject({ admin: true, loaded: true });
    expect(publishedState().list.map((x) => x.id)).toEqual(['tpl1']);
    await unpublishTemplate('tpl1');
    expect(publishedState().list).toEqual([]);

    setTemplatesBackend(e2eTemplatesBackend(false));
    await expect(publishTemplate(t)).rejects.toThrow(/Only Wakeel Pro admins/);
    await loadPublished(true);
    expect(publishedState().admin).toBe(false);
  });
});

describe('published templates from Supabase', () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock('../../src/lib/cloud/client');
  });

  async function withClient(opts: { session: boolean; result: { data: unknown; error: { message: string } | null } }) {
    vi.resetModules();
    const select = vi.fn(() => ({ order: () => Promise.resolve(opts.result) }));
    const upsert = vi.fn(() => Promise.resolve({ error: { message: 'new row violates row-level security policy for table "shared_templates"' } }));
    vi.doMock('../../src/lib/cloud/client', () => ({
      cloudEnabled: true,
      supabase: () => ({
        auth: { getSession: () => Promise.resolve({ data: { session: opts.session ? { user: { id: 'u' } } : null } }) },
        from: () => ({ select, upsert }),
        rpc: () => Promise.resolve({ data: false, error: null }),
      }),
    }));
    const mod = await import('../../src/lib/cloud/sharedTemplates');
    return { be: mod.supabaseTemplatesBackend(), select, upsert };
  }

  it('signed out: no request, no templates', async () => {
    const { be, select } = await withClient({ session: false, result: { data: [], error: null } });
    expect(await be.list()).toEqual([]);
    expect(select).not.toHaveBeenCalled();
  });

  it('the table not created yet: no templates, no error', async () => {
    const { be } = await withClient({ session: true, result: { data: null, error: { message: 'relation "public.shared_templates" does not exist' } } });
    expect(await be.list()).toEqual([]);
  });

  it('signed in: the published rows, cleaned', async () => {
    const { be } = await withClient({ session: true, result: { data: [{ id: 'p', title: 'P', category: 'Family', court: 'Family Court', fields: [], body: 'Text' }, { junk: true }], error: null } });
    expect(await be.list()).toEqual([{ id: 'p', title: 'P', category: 'Family', court: 'Family Court', fields: [], body: 'Text' }]);
  });

  it('publishing as a non-admin says only admins can', async () => {
    const { be } = await withClient({ session: true, result: { data: [], error: null } });
    await expect(be.publish({ id: 'x', title: 'X', category: 'Civil', court: '', fields: [], body: 'b' })).rejects.toThrow('Only Wakeel Pro admins can publish templates.');
  });
});
