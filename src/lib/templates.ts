import type { CaseCategory, Db, DraftTemplate, TemplateField } from '../types';
import { TEMPLATE_UR } from '../data/urduNames';

export function fillTemplate(body: string, fields: TemplateField[], values: Record<string, string>): string {
  const labels = new Map(fields.map((f) => [f.key, f.label]));
  return body.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_m, key: string) => {
    const v = values[key];
    if (v != null && v.trim() !== '') return v;
    return `[${labels.get(key) ?? key}]`;
  });
}

/**
 * Where a template on the Drafting page comes from:
 *  - builtin:   ships with the app (read-only)
 *  - published: published by Wakeel Pro to every user (read-only, except for app admins)
 *  - mine:      made by me from my own draft
 *  - chamber:   made by a colleague and shared with the chamber
 */
export type TemplateSource = 'builtin' | 'published' | 'mine' | 'chamber';

export interface ListedTemplate {
  t: DraftTemplate;
  source: TemplateSource;
  /** Also published to every user (one of the practice's own templates an admin published). */
  published: boolean;
}

/** Every template this person can use: built-in, then published, then the practice's own (newest first). */
export function listAllTemplates(db: Pick<Db, 'templates' | 'userTemplates' | 'me'>, published: DraftTemplate[]): ListedTemplate[] {
  const own = db.userTemplates ?? [];
  const ownIds = new Set(own.map((t) => t.id));
  const builtinIds = new Set(db.templates.map((t) => t.id));
  const pubIds = new Set(published.map((t) => t.id));
  const newest = (a: DraftTemplate, b: DraftTemplate) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
  return [
    ...db.templates.map((t) => ({ t, source: 'builtin' as const, published: false })),
    ...published.filter((t) => !ownIds.has(t.id) && !builtinIds.has(t.id)).map((t) => ({ t, source: 'published' as const, published: true })),
    ...[...own]
      .sort(newest)
      .map((t) => ({ t, source: (t.ownerId && t.ownerId !== db.me.id ? 'chamber' : 'mine') as TemplateSource, published: pubIds.has(t.id) })),
  ];
}

/** One template by id from any source (the practice's own copy wins over a published one). */
export function findTemplate(db: Pick<Db, 'templates' | 'userTemplates' | 'me'>, published: DraftTemplate[], id: string): ListedTemplate | undefined {
  return listAllTemplates(db, published).find((x) => x.t.id === id);
}

/** Link to fill a template: built-in ones have their own page; the rest open by id. */
export function templateHref(x: Pick<ListedTemplate, 't' | 'source'>): string {
  return x.source === 'builtin' ? `/app/drafting/${x.t.id}/` : `/app/drafting/use/?id=${encodeURIComponent(x.t.id)}`;
}

/** A template matches when every word typed appears in its title or court, and it is in the chosen area. */
export function templateMatches(t: Pick<DraftTemplate, 'title' | 'court' | 'category'> & { id?: string }, q: string, cat: CaseCategory | ''): boolean {
  if (cat && t.category !== cat) return false;
  // The Urdu name too, so "خلع" or "ضمانت" finds a template in either language.
  const hay = `${t.title} ${t.court} ${(t.id && TEMPLATE_UR[t.id]) || ''}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}
