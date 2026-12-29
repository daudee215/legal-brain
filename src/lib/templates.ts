import type { Case, CaseCategory, Court, Db, DraftTemplate, TemplateField } from '../types';
import { TEMPLATE_UR } from '../data/urduNames';
import { tokens } from './conflicts';

/** "IN THE COURT OF {{court}}", perhaps with a fixed ending such as ", FAMILY COURT". */
const COURT_LINE = /^IN THE COURT OF \{\{\s*court\s*\}\}(, .+)?$/m;
const SUPERIOR = /\b(?:high|supreme|supreme appellate|constitutional) court\b/i;

/** Does the court's name already say the heading's fixed ending (", FAMILY COURT", ", LAHORE")? */
const says = (court: string, ending: string) => tokens(court).includes(tokens(ending)[0]);

/** The heading for the court filled in: "IN THE LAHORE HIGH COURT", and never "JUDGE FAMILY COURT-III, FAMILY COURT". */
function courtHeading(body: string, court: string): string {
  return body.replace(COURT_LINE, (_line, ending = '') => {
    if (SUPERIOR.test(court)) return `IN ${/^the\s/i.test(court) ? '' : 'THE '}{{court}}${ending}`;
    return `IN THE COURT OF {{court}}${says(court, ending) ? '' : ending}`;
  });
}

export function fillTemplate(body: string, fields: TemplateField[], values: Record<string, string>): string {
  const byKey = new Map(fields.map((f) => [f.key, f]));
  return courtHeading(body, (values.court ?? '').trim()).replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_m, key: string) => {
    const v = values[key];
    const f = byKey.get(key);
    if (v == null || v.trim() === '') return `[${f?.label ?? key}]`;
    // A date box gives 2020-03-01; pleadings say 01.03.2020.
    return f?.type === 'date' ? v.replace(/^(\d{4})-(\d\d)-(\d\d)$/, '$3.$2.$1') : v;
  });
}

/** A case title split at its first "v.", "vs", "versus", "v/s", "-Vs-" or "بنام"; one part when there is none. */
export function titleSides(title: string): string[] {
  const t = title.trim().replace(/\s+/g, ' ');
  const m = /^(.+?)(?:\s+(?:v(?:\.?\/?s)?|versus|بنام)\.?\s+|[\s\-–—]+(?:vs|versus|v\/s)\.?[\s\-–—]+)(.+)$/i.exec(t);
  return m ? [m[1], m[2]] : [t];
}

/** A closing bracket that is part of a name, as in "Zahid Traders (Pvt)", not a note such as "(Maintenance)". */
const NAME_BRACKET = /\((?:pvt|private|regd?|registered|smc|ltd|limited|guarantee|pakistan|deceased|late|minors?)\b[^()]*\)\s*$/i;

/** The parties named in a case title, without the note some titles end with. */
export function titleParties(title: string): string[] {
  const bare = NAME_BRACKET.test(title) ? title : title.replace(/\s*\((?:[^()]|\([^()]*\))*\)\s*$/, '');
  return titleSides(bare.trim() || title);
}

/** The State as a party, but not State Bank or State Life. */
const isState = (party: string) => /^(?:the\s+)?state(?:$|\s*[,.&(/]|\s+(?:etc|and|through|thr|of)\b)/i.test(party) || /^(?:سرکار|ریاست)(?:$|\s*(?:بذریعہ|وغیرہ))/.test(party);

/** Which party our client is: 0 or 1, or -1 when the names do not tell. */
function clientSide(client: string, parties: string[]): number {
  const q = tokens(client);
  const within = (a: string[], b: string[]) => a.length > 0 && a.every((w) => b.includes(w));
  const named = parties.map((p) => within(q, tokens(p)));
  const shorter = parties.map((p) => within(tokens(p), q)); // the title gives less of the name than the client's record
  for (const [a, b] of [named, shorter]) if (a !== b) return a ? 0 : 1;
  return -1;
}

/**
 * What "Fill from a case" puts in the blanks. Petitioner, appellant and applicant are whoever files this paper, which is
 * not always the first name in the title; plaintiff and defendant keep the title's order.
 */
export function caseValues(t: Pick<DraftTemplate, 'fields' | 'body'>, c: Case, court: Court | undefined, client: string, advocate: string): Record<string, string> {
  const [first, second] = titleParties(c.title);
  const filedBy = t.fields.find((f) => ['petitioner', 'appellant', 'applicant'].includes(f.key))?.label ?? '';
  let filer = client || first;
  let other = '';
  if (second) {
    [filer, other] = [first, second];
    const ours = clientSide(client, [first, second]);
    const state = [first, second].findIndex(isState);
    // "The State v. X" names only the accused: anyone else filing is our client.
    const accusedFiles = /accused|convict/i.test(filedBy);
    const elseFiles = !accusedFiles && (state === 0 || (state === 1 && /complainant|aggrieved/i.test(filedBy)));
    if (ours === 1 || (ours < 0 && state === 0 && accusedFiles)) [filer, other] = [second, first];
    else if (ours < 0 && elseFiles) [filer, other] = [client, `${state === 0 ? second : first} and ${state === 0 ? first : second}`];
  }
  return {
    court: courtName(t, c, court),
    petitioner: filer,
    appellant: filer,
    applicant: filer,
    respondents: other,
    respondent: other,
    plaintiff: second ? first : filer,
    defendant: second ?? '',
    client,
    case_title: c.title,
    suit_no: c.caseNo,
    case_no: c.caseNo,
    advocate,
  };
}

/** The court for the heading. "IN THE COURT OF" needs the judge: our list only names a district's courthouse, so without a judge it stays blank. */
function courtName(t: Pick<DraftTemplate, 'fields' | 'body'>, c: Case, court: Court | undefined): string {
  if (!court) return '';
  const line = COURT_LINE.exec(t.body);
  if (!line) return court.name.toUpperCase();
  // A High Court has no "FAMILY COURT" in it, but "LAHORE" or "KARACHI" after its name is only where it sits.
  if (court.level !== 'District') return line[1] && !says(`${court.name} ${court.city}`, line[1]) ? '' : court.name.toUpperCase();
  // An appeal or transfer goes to a court above the one the case is in.
  const judge = t.fields.some((f) => ['trial_court', 'from_court'].includes(f.key)) ? '' : c.judge.trim();
  if (!judge) return '';
  return (judge.toLowerCase().includes(court.city.toLowerCase()) ? judge : `${judge}, ${court.city}`).toUpperCase();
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
