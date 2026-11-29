/**
 * Templates the operators publish to every Wakeel Pro user (supabase/templates.sql, table public.shared_templates).
 *
 * Every signed-in user reads them; only app admins (public.app_admins) may publish, change or remove one —
 * the database refuses anyone else. Signed out, offline, or before the SQL has been run, the list is simply
 * empty: nothing here ever throws at the drafting page.
 *
 * Under Playwright a pretend server (window.__lbE2ECloud, see e2eCloud.ts) stands in for Supabase.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { CASE_CATEGORIES, type CaseCategory, type DraftTemplate, type TemplateField } from '../../types';
import { amIAdmin } from './admin';
import { cloudEnabled, supabase } from './client';
import { e2eCloud } from './e2eCloud';

export interface TemplatesBackend {
  /** Published templates, or [] when there are none or they cannot be reached. */
  list(): Promise<DraftTemplate[]>;
  /** True only for app admins. */
  isAdmin(): Promise<boolean>;
  /** Add or replace (same id) a published template. Admins only. */
  publish(t: DraftTemplate): Promise<void>;
  /** Take a published template down. Admins only. */
  unpublish(id: string): Promise<void>;
}

const TYPES: TemplateField['type'][] = ['text', 'date', 'textarea'];

/** A row from the server as a DraftTemplate, or null when it is not one. */
export function rowToTemplate(r: unknown): DraftTemplate | null {
  const o = (r && typeof r === 'object' ? r : null) as Record<string, unknown> | null;
  if (!o || typeof o.id !== 'string' || typeof o.title !== 'string' || typeof o.body !== 'string' || !o.body) return null;
  const fields: TemplateField[] = (Array.isArray(o.fields) ? o.fields : [])
    .map((f) => (f && typeof f === 'object' ? (f as Record<string, unknown>) : null))
    .filter((f): f is Record<string, unknown> => !!f && typeof f.key === 'string')
    .map((f) => ({
      key: f.key as string,
      label: typeof f.label === 'string' && f.label ? f.label : (f.key as string),
      type: TYPES.includes(f.type as TemplateField['type']) ? (f.type as TemplateField['type']) : 'text',
    }));
  const category = CASE_CATEGORIES.includes(o.category as CaseCategory) ? (o.category as CaseCategory) : 'Civil';
  const t: DraftTemplate = { id: o.id, title: o.title, category, court: typeof o.court === 'string' ? o.court : '', fields, body: o.body };
  if (typeof o.updated_at === 'string') t.updatedAt = o.updated_at;
  return t;
}

/** What goes to the server: the template itself, never who in the chamber made it or its sharing flag. */
export function templateToRow(t: DraftTemplate) {
  return { id: t.id, title: t.title, category: t.category, court: t.court, fields: t.fields.map((f) => ({ key: f.key, label: f.label, type: f.type })), body: t.body };
}

function check(r: { error: { message: string } | null }) {
  if (r.error) throw new Error(/row-level security|permission denied|42501/i.test(r.error.message) ? 'Only Wakeel Pro admins can publish templates.' : r.error.message);
}

export function supabaseTemplatesBackend(): TemplatesBackend {
  return {
    async list() {
      if (!cloudEnabled) return [];
      try {
        const { data: session } = await supabase().auth.getSession();
        if (!session.session) return [];
        const r = await supabase().from('shared_templates').select('id,title,category,court,fields,body,updated_at').order('title');
        if (r.error || !Array.isArray(r.data)) return []; // e.g. templates.sql not run yet
        return r.data.map(rowToTemplate).filter((x): x is DraftTemplate => !!x);
      } catch {
        return [];
      }
    },
    isAdmin: amIAdmin,
    async publish(t) {
      check(await supabase().from('shared_templates').upsert(templateToRow(t)));
    },
    async unpublish(id) {
      check(await supabase().from('shared_templates').delete().eq('id', id));
    },
  };
}

const E2E_KEY = 'lb.e2e.server.sharedTemplates';

/** The Playwright stand-in: published templates kept in this browser's localStorage. */
export function e2eTemplatesBackend(admin: boolean): TemplatesBackend {
  const read = (): DraftTemplate[] => {
    try {
      const v = JSON.parse(window.localStorage.getItem(E2E_KEY) ?? '[]') as unknown[];
      return v.map(rowToTemplate).filter((x): x is DraftTemplate => !!x);
    } catch {
      return [];
    }
  };
  const write = (rows: DraftTemplate[]) => window.localStorage.setItem(E2E_KEY, JSON.stringify(rows.map(templateToRow)));
  return {
    async list() {
      return read();
    },
    async isAdmin() {
      return admin;
    },
    async publish(t) {
      if (!admin) throw new Error('Only Wakeel Pro admins can publish templates.');
      write([...read().filter((x) => x.id !== t.id), t]);
    },
    async unpublish(id) {
      if (!admin) throw new Error('Only Wakeel Pro admins can publish templates.');
      write(read().filter((x) => x.id !== id));
    },
  };
}

let override: TemplatesBackend | null = null;
/** Swap the backend (unit tests). */
export function setTemplatesBackend(b: TemplatesBackend | null) {
  override = b;
  state = { list: [], admin: false, loaded: false };
  loading = null;
}
function backend(): TemplatesBackend {
  if (override) return override;
  const fake = e2eCloud();
  if (fake) return e2eTemplatesBackend(!!fake.admin);
  return supabaseTemplatesBackend();
}

interface State {
  list: DraftTemplate[];
  admin: boolean;
  loaded: boolean;
}
let state: State = { list: [], admin: false, loaded: false };
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());
const EMPTY: State = { list: [], admin: false, loaded: false };

/** Fetch the published templates (and whether this person may publish). Never throws. */
export function loadPublished(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = (async () => {
    const be = backend();
    const [list, admin] = await Promise.all([be.list().catch(() => []), be.isAdmin().catch(() => false)]);
    state = { list, admin, loaded: true };
    emit();
  })();
  return loading;
}

/** Forget what was loaded (signing out). */
export function clearPublished() {
  state = { list: [], admin: false, loaded: false };
  loading = null;
  emit();
}

export function publishedState(): State {
  return state;
}

/** Publish (or update) a template for every Wakeel Pro user. Admins only; throws with the reason otherwise. */
export async function publishTemplate(t: DraftTemplate): Promise<void> {
  await backend().publish({ ...t, updatedAt: new Date().toISOString() });
  await loadPublished(true);
}

/** Take a template down from every user's list. Admins only. */
export async function unpublishTemplate(id: string): Promise<void> {
  await backend().unpublish(id);
  await loadPublished(true);
}

/**
 * The published templates and whether this person is an app admin. `enabled` false (signed out, or a practice
 * kept on this device) shows none and never calls the server.
 */
export function usePublished(enabled: boolean): State {
  const s = useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => state,
    () => EMPTY,
  );
  useEffect(() => {
    if (enabled) void loadPublished();
    else if (state.loaded) clearPublished(); // signed out: forget the last person's list and admin flag
  }, [enabled]);
  return enabled ? s : { ...EMPTY, loaded: true };
}
