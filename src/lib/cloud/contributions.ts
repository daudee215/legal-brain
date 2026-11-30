/**
 * Library contributions (supabase/contributions.sql): a signed-in lawyer uploads a judgment, a law or a
 * public-domain book as a PDF; an app admin checks it is free to share and approves it; it then appears in the
 * shared library for everyone and the uploader gets bonus AI credits.
 *
 * Under Playwright a pretend server (window.__lbE2ECloud, see e2eCloud.ts) stands in for Supabase.
 */
import { SHARED_LIBRARY } from '../sharedLibrary';
import { amIAdmin } from './admin';
import { cloudEnabled, supabase } from './client';
import { e2eCloud } from './e2eCloud';
import { safeFileName } from './storage';

export const LIBRARY_BUCKET = 'library-uploads';
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export type ContributionKind = 'judgment' | 'statute' | 'book';
export const CONTRIBUTION_KINDS: ContributionKind[] = ['judgment', 'statute', 'book'];
/** Why it may be shared. */
export type ContributionBasis = 'publicRecord' | 'government' | 'publicDomain' | 'open';
export const CONTRIBUTION_BASES: ContributionBasis[] = ['publicRecord', 'government', 'publicDomain', 'open'];

/** Credits for an approved upload. Must match public.library_reward() in contributions.sql. */
export const REWARD: Record<ContributionKind, number> = { book: 20, statute: 10, judgment: 5 };

/** The usual basis for each kind, picked when the kind changes. */
export const DEFAULT_BASIS: Record<ContributionKind, ContributionBasis> = { judgment: 'publicRecord', statute: 'government', book: 'publicDomain' };

export interface ContributionMeta {
  kind: ContributionKind;
  title: string;
  /** Author, issuing body, or court. */
  issuer: string;
  year?: number;
  basis: ContributionBasis;
  sourceUrl: string;
  note: string;
}

export type ContributionStatus = 'pending' | 'approved' | 'rejected';

export interface Contribution extends ContributionMeta {
  id: string;
  status: ContributionStatus;
  reviewNote: string;
  credits: number;
  filePath: string;
  fileBytes: number;
  createdAt: string;
  reviewedAt?: string;
  /** Admin queue only. */
  email?: string;
}

export interface ContributionsBackend {
  mine(): Promise<Contribution[]>;
  published(): Promise<Contribution[]>;
  /** 'file' or 'title' when the same thing is already in the library or waiting for review. */
  duplicate(sha256: string, kind: ContributionKind, title: string): Promise<'file' | 'title' | null>;
  submit(file: Blob, fileName: string, sha256: string, meta: ContributionMeta, onProgress?: (p: number) => void): Promise<void>;
  withdraw(c: Contribution): Promise<void>;
  /** A link that opens the PDF (valid for a few minutes). */
  fileUrl(path: string): Promise<string>;
  isAdmin(): Promise<boolean>;
  queue(): Promise<Contribution[]>;
  review(id: string, approve: boolean, note: string, credits?: number): Promise<void>;
  unpublish(id: string, note: string): Promise<void>;
}

// ── Pure helpers (unit tested) ──────────────────────────────────────────────

/** The same normalisation as title_key in contributions.sql: lower case, runs of non-letters/digits become one space. */
export function titleKey(kind: string, title: string): string {
  return `${kind}:${title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')}`;
}

/** Hex SHA-256 of the file's bytes. */
export async function sha256Hex(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Problems with the form, in order; [] when it can be sent. Messages are i18n keys. */
export function validateContribution(meta: ContributionMeta, file: { name: string; size: number; type: string } | null): string[] {
  const out: string[] = [];
  if (!file) out.push('contrib.err.noFile');
  else {
    if (!(file.type === 'application/pdf' || /\.pdf$/i.test(file.name))) out.push('contrib.err.notPdf');
    if (file.size > MAX_UPLOAD_BYTES) out.push('contrib.err.tooBig');
  }
  const title = meta.title.trim();
  if (title.length < 3 || title.length > 300) out.push('contrib.err.title');
  if (meta.kind === 'judgment' && !meta.issuer.trim()) out.push('contrib.err.court');
  if (meta.year !== undefined && (!Number.isInteger(meta.year) || meta.year < 1800 || meta.year > 2100)) out.push('contrib.err.year');
  if (meta.sourceUrl.trim() && !/^https?:\/\/\S+$/i.test(meta.sourceUrl.trim())) out.push('contrib.err.url');
  if ((meta.basis === 'open' || meta.basis === 'publicDomain') && !meta.sourceUrl.trim() && !meta.note.trim()) out.push('contrib.err.explain');
  return out;
}

/** True when a curated shared-library entry already has this title (case and punctuation ignored). */
export function inCuratedLibrary(title: string): boolean {
  const k = titleKey('', title);
  return SHARED_LIBRARY.some((e) => titleKey('', e.title) === k);
}

/** Where the file goes: <user id>/<random>-<safe name>.pdf */
export function uploadPath(userId: string, fileName: string, rand = crypto.randomUUID()): string {
  const safe = safeFileName(fileName).replace(/\.pdf$/i, '') || 'upload';
  return `${userId}/${rand}-${safe}.pdf`;
}

/** A server row as a Contribution, or null. */
export function rowToContribution(r: unknown): Contribution | null {
  const o = (r && typeof r === 'object' ? r : null) as Record<string, unknown> | null;
  if (!o || typeof o.id !== 'string' || typeof o.title !== 'string' || typeof o.file_path !== 'string') return null;
  const kind = CONTRIBUTION_KINDS.includes(o.kind as ContributionKind) ? (o.kind as ContributionKind) : null;
  if (!kind) return null;
  const status: ContributionStatus = o.status === 'approved' || o.status === 'rejected' ? o.status : o.published_at ? 'approved' : 'pending';
  const c: Contribution = {
    id: o.id,
    kind,
    title: o.title,
    issuer: typeof o.issuer === 'string' ? o.issuer : '',
    basis: CONTRIBUTION_BASES.includes(o.basis as ContributionBasis) ? (o.basis as ContributionBasis) : DEFAULT_BASIS[kind],
    sourceUrl: typeof o.source_url === 'string' ? o.source_url : '',
    note: typeof o.note === 'string' ? o.note : '',
    status,
    reviewNote: typeof o.review_note === 'string' ? o.review_note : '',
    credits: typeof o.credits === 'number' ? o.credits : 0,
    filePath: o.file_path,
    fileBytes: typeof o.file_bytes === 'number' ? o.file_bytes : Number(o.file_bytes) || 0,
    createdAt: typeof o.created_at === 'string' ? o.created_at : typeof o.published_at === 'string' ? o.published_at : '',
  };
  if (typeof o.year === 'number') c.year = o.year;
  const reviewed = typeof o.reviewed_at === 'string' ? o.reviewed_at : typeof o.published_at === 'string' ? o.published_at : undefined;
  if (reviewed) c.reviewedAt = reviewed;
  if (typeof o.email === 'string') c.email = o.email;
  return c;
}

function metaToRow(meta: ContributionMeta) {
  return {
    kind: meta.kind,
    title: meta.title.trim(),
    issuer: meta.issuer.trim(),
    year: meta.year ?? null,
    basis: meta.basis,
    source_url: meta.sourceUrl.trim(),
    note: meta.note.trim(),
  };
}

function friendly(message: string): string {
  if (/library_submissions_sha/.test(message)) return 'This file is already in the library or waiting for review.';
  if (/library_submissions_title/.test(message)) return 'Something with this title is already in the library or waiting for review.';
  if (/relation .*library_submissions.* does not exist|library_duplicate|404/i.test(message)) return 'Uploading to the library is not switched on yet. Please try again later.';
  if (/row-level security|permission denied|42501/i.test(message)) return 'Only Wakeel Pro admins can do that.';
  return message;
}
function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(friendly(r.error.message));
  return r.data;
}

// ── Supabase ────────────────────────────────────────────────────────────────

export function supabaseContributionsBackend(): ContributionsBackend {
  const sb = () => supabase();
  const COLS = 'id,kind,title,issuer,year,basis,source_url,note,file_path,file_bytes,status,review_note,credits,created_at,reviewed_at';
  return {
    async mine() {
      if (!cloudEnabled) return [];
      const { data: s } = await sb().auth.getSession();
      const me = s.session?.user.id;
      if (!me) return [];
      const r = await sb().from('library_submissions').select(COLS).eq('user_id', me).order('created_at', { ascending: false });
      if (r.error || !Array.isArray(r.data)) return [];
      return r.data.map(rowToContribution).filter((x): x is Contribution => !!x);
    },
    async published() {
      if (!cloudEnabled) return [];
      const { data: s } = await sb().auth.getSession();
      if (!s.session) return [];
      const r = await sb().from('library_published').select('*').order('published_at', { ascending: false });
      if (r.error || !Array.isArray(r.data)) return [];
      return r.data.map(rowToContribution).filter((x): x is Contribution => !!x);
    },
    async duplicate(sha, kind, title) {
      const v = check(await sb().rpc('library_duplicate', { p_sha256: sha, p_kind: kind, p_title: title }));
      return v === 'file' || v === 'title' ? v : null;
    },
    async submit(file, fileName, sha, meta, onProgress) {
      const { data: s } = await sb().auth.getSession();
      const me = s.session?.user.id;
      if (!me) throw new Error('Please log in again.');
      const path = uploadPath(me, fileName);
      const up = await sb().storage.from(LIBRARY_BUCKET).upload(path, file, { contentType: 'application/pdf', upsert: false });
      if (up.error) throw new Error(friendly(up.error.message));
      onProgress?.(0.9);
      const ins = await sb()
        .from('library_submissions')
        .insert({ ...metaToRow(meta), file_path: path, file_bytes: file.size, sha256: sha });
      if (ins.error) {
        await sb().storage.from(LIBRARY_BUCKET).remove([path]);
        throw new Error(friendly(ins.error.message));
      }
      onProgress?.(1);
    },
    async withdraw(c) {
      check(await sb().from('library_submissions').delete().eq('id', c.id));
      await sb().storage.from(LIBRARY_BUCKET).remove([c.filePath]);
    },
    async fileUrl(path) {
      const r = await sb().storage.from(LIBRARY_BUCKET).createSignedUrl(path, 600);
      if (r.error || !r.data) throw new Error(friendly(r.error?.message ?? 'not found'));
      return r.data.signedUrl;
    },
    isAdmin: amIAdmin,
    async queue() {
      const v = check(await sb().rpc('library_admin_queue')) as unknown[] | null;
      return (v ?? []).map(rowToContribution).filter((x): x is Contribution => !!x);
    },
    async review(id, approve, note, credits) {
      check(await sb().rpc('library_admin_review', { p_id: id, p_approve: approve, p_note: note, p_credits: credits ?? null }));
    },
    async unpublish(id, note) {
      check(await sb().rpc('library_admin_unpublish', { p_id: id, p_note: note }));
    },
  };
}

// ── Playwright stand-in: rows and files in this browser's localStorage ─────

const E2E_ROWS = 'lb.e2e.server.librarySubmissions';
const E2E_FILE = (path: string) => `lb.e2e.server.libraryFile.${path}`;

export function e2eContributionsBackend(userId: string, admin: boolean): ContributionsBackend {
  type Row = Record<string, unknown> & { id: string; user_id: string; status: ContributionStatus; sha256: string; kind: string; title: string; file_path: string };
  const read = (): Row[] => {
    try {
      return JSON.parse(window.localStorage.getItem(E2E_ROWS) ?? '[]') as Row[];
    } catch {
      return [];
    }
  };
  const write = (rows: Row[]) => window.localStorage.setItem(E2E_ROWS, JSON.stringify(rows));
  const live = (r: Row) => r.status !== 'rejected';
  const list = (rows: Row[]) => rows.map(rowToContribution).filter((x): x is Contribution => !!x);
  const mustAdmin = () => {
    if (!admin) throw new Error('Only Wakeel Pro admins can do that.');
  };
  return {
    async mine() {
      return list(read().filter((r) => r.user_id === userId).reverse());
    },
    async published() {
      return list(read().filter((r) => r.status === 'approved').reverse());
    },
    async duplicate(sha, kind, title) {
      const rows = read().filter(live);
      if (rows.some((r) => r.sha256 === sha)) return 'file';
      if (rows.some((r) => titleKey(r.kind, r.title) === titleKey(kind, title))) return 'title';
      return null;
    },
    async submit(file, fileName, sha, meta, onProgress) {
      if ((await this.duplicate(sha, meta.kind, meta.title)) !== null) throw new Error('This is already in the library or waiting for review.');
      const path = uploadPath(userId, fileName);
      window.localStorage.setItem(E2E_FILE(path), String(file.size));
      write([
        ...read(),
        { id: crypto.randomUUID(), user_id: userId, ...metaToRow(meta), file_path: path, file_bytes: file.size, sha256: sha, status: 'pending', review_note: '', credits: 0, created_at: new Date().toISOString(), email: `${userId}@example.test` },
      ]);
      onProgress?.(1);
    },
    async withdraw(c) {
      write(read().filter((r) => !(r.id === c.id && r.user_id === userId && r.status === 'pending')));
    },
    async fileUrl() {
      return 'about:blank';
    },
    async isAdmin() {
      return admin;
    },
    async queue() {
      mustAdmin();
      return list(read().filter((r) => r.status === 'pending'));
    },
    async review(id, approve, note, credits) {
      mustAdmin();
      if (!approve && !note.trim()) throw new Error('Please give the uploader a reason.');
      write(
        read().map((r) =>
          r.id === id && r.status === 'pending'
            ? { ...r, status: approve ? 'approved' : 'rejected', review_note: note, credits: approve ? (credits ?? REWARD[r.kind as ContributionKind]) : 0, reviewed_at: new Date().toISOString() }
            : r,
        ),
      );
    },
    async unpublish(id, note) {
      mustAdmin();
      write(read().map((r) => (r.id === id && r.status === 'approved' ? { ...r, status: 'rejected', review_note: note } : r)));
    },
  };
}

let override: ContributionsBackend | null = null;
/** Swap the backend (unit tests). */
export function setContributionsBackend(b: ContributionsBackend | null) {
  override = b;
}
export function contributions(): ContributionsBackend {
  if (override) return override;
  const fake = e2eCloud();
  if (fake) return e2eContributionsBackend(fake.userId, !!fake.admin);
  return supabaseContributionsBackend();
}

/** Check, then upload. Throws a readable message (duplicate, too big…). */
export async function contribute(file: File, meta: ContributionMeta, onProgress?: (p: number) => void): Promise<void> {
  if (inCuratedLibrary(meta.title)) throw new Error('This title is already in the shared library.');
  const be = contributions();
  const sha = await sha256Hex(file);
  const dup = await be.duplicate(sha, meta.kind, meta.title);
  if (dup === 'file') throw new Error('This file is already in the library or waiting for review.');
  if (dup === 'title') throw new Error('Something with this title is already in the library or waiting for review.');
  await be.submit(file, file.name, sha, meta, onProgress);
}
