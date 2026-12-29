/**
 * The AI assistant, browser side: calls the Supabase Edge Function (supabase/functions/assistant), turns its replies
 * into states the page can show, renders answers with clickable citations, and keeps each person's chats on their own
 * device only (localStorage, keyed by their user id — never synced, never in a chamber backup).
 */
import type { Credits, Passage } from '../../supabase/functions/assistant/core';
import { splitTitle } from './conflicts';
import { SUPPORT_EMAIL } from './legal';

export type { Credits, Passage };

export type Reply =
  /** `used`: the tags of the passages the function worked from (it may leave some out). An older function does not say. */
  | { kind: 'ok'; credits: Credits; answer?: string; lang?: 'en' | 'ur'; cached?: boolean; truncated?: boolean; refused?: boolean; used?: string[] }
  | { kind: 'no_credits'; credits: Credits }
  /** The function isn't deployed, the API key isn't set, or ai.sql hasn't been run. */
  | { kind: 'not_configured' }
  /** The connection failed. Before the first reply it may also mean the function isn't deployed. */
  | { kind: 'unreachable' }
  | { kind: 'signed_out' }
  | { kind: 'offline' }
  | { kind: 'error'; credits?: Credits | null };

export interface AssistantBackend {
  /** Who is signed in (chats are kept per person), or null. */
  userId(): Promise<string | null>;
  status(): Promise<Reply>;
  ask(question: string, passages: Passage[], cacheable: boolean): Promise<Reply>;
  retrieve(question: string): Promise<Passage[]>;
}

type Fetch = typeof fetch;

/** Map one HTTP exchange with the function to a Reply. Pure apart from the fetch it is given. */
export async function callFunction(url: string, token: string, apikey: string, body: unknown, f: Fetch = fetch): Promise<Reply> {
  let res: Response;
  try {
    res = await f(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, apikey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    // A function that isn't deployed answers without CORS headers, which the browser reports as a network failure too.
    return typeof navigator !== 'undefined' && navigator.onLine === false ? { kind: 'offline' } : { kind: 'unreachable' };
  }
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* not JSON (e.g. a gateway page) */
  }
  const credits = (data.credits ?? null) as Credits | null;
  if (res.ok && credits) {
    return {
      kind: 'ok',
      credits,
      answer: typeof data.answer === 'string' ? data.answer : undefined,
      lang: data.lang === 'ur' ? 'ur' : 'en',
      cached: data.cached === true,
      truncated: data.truncated === true,
      refused: data.refused === true,
      used: Array.isArray(data.used) ? data.used.filter((x): x is string => typeof x === 'string') : undefined,
    };
  }
  if (res.status === 402 && credits) return { kind: 'no_credits', credits };
  if (res.status === 401) return { kind: 'signed_out' };
  if (res.status === 404 || res.status === 503 || data.error === 'not_configured') return { kind: 'not_configured' };
  return { kind: 'error', credits };
}

/** Lower-case words of the names in this person's own practice (clients, case parties). */
export function practiceNames(db: { clients: { name: string }[]; cases: { title: string }[] }): string[] {
  const names = new Set<string>();
  const add = (s: string) => {
    const n = s.trim().toLowerCase();
    if (n.length >= 4 && !/^(the state|state|government|federation of pakistan|province of punjab|سرکار|ریاست)$/.test(n)) names.add(n);
  };
  for (const c of db.clients) add(c.name);
  for (const k of db.cases) for (const side of splitTitle(k.title)) add(side);
  return [...names];
}

/** May this question share a cached answer? Not if it names anyone from the practice (the server checks more). */
export function isCacheable(question: string, names: string[]): boolean {
  const q = question.toLowerCase();
  return question.length <= 300 && !names.some((n) => q.includes(n));
}

// ── Answer rendering ────────────────────────────────────────────────────────

export type Inline = { t: 'text'; s: string } | { t: 'bold'; s: string } | { t: 'cite'; p: Passage };
export type Block = { t: 'p'; parts: Inline[] } | { t: 'li'; parts: Inline[] };

function inline(line: string, byTag: Map<string, Passage>): Inline[] {
  const out: Inline[] = [];
  const re = /\[(P\d+(?:\s*[,;]\s*P\d+)*)\]|\*\*([^*]+)\*\*/g;
  let last = 0;
  for (const m of line.matchAll(re)) {
    if (m.index! > last) out.push({ t: 'text', s: line.slice(last, m.index) });
    if (m[2]) out.push({ t: 'bold', s: m[2] });
    else {
      const tags = m[1].split(/\s*[,;]\s*/);
      const known = tags.map((tg) => byTag.get(tg)).filter((p): p is Passage => Boolean(p));
      if (known.length) known.forEach((p) => out.push({ t: 'cite', p }));
      else out.push({ t: 'text', s: m[0] });
    }
    last = m.index! + m[0].length;
  }
  if (last < line.length) out.push({ t: 'text', s: line.slice(last) });
  return out;
}

/** Turn the model's plain text into paragraphs and bullets, with [P1] tags as links to the passage they cite. */
export function parseAnswer(text: string, passages: Passage[]): Block[] {
  const byTag = new Map(passages.map((p) => [p.tag, p]));
  const blocks: Block[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/^#+\s*/, '');
    if (!line) continue;
    const bullet = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    blocks.push(bullet ? { t: 'li', parts: inline(bullet[1], byTag) } : { t: 'p', parts: inline(line, byTag) });
  }
  return blocks;
}

export const hasDisclaimer = (text: string) => /not legal advice|قانونی مشورہ نہیں/i.test(text);

/** A short label for a citation chip: the reported citation, or the case title / statute and section. */
export function shortCitation(p: Passage): string {
  const first = p.citation.split(', ');
  return p.kind === 'statute' ? p.citation.replace(/\s*\(.*\)$/, '') : first.length > 1 && /\d{4}/.test(first[1]) ? first[1] : first[0];
}

// ── Credits ─────────────────────────────────────────────────────────────────

export const totalCredits = (c: Credits) => c.balance + c.bonus;

/** "Request more credits": an email to support, nothing else (no payments yet). */
export function requestCreditsMailto(email: string, credits: Credits | null): string {
  const subject = 'Request for more AI credits';
  const body = [
    'Hello Wakeel Pro,',
    '',
    'I have used my AI assistant credits for this month. Please could I have more?',
    '',
    `Account email: ${email || '(the email I sign in with)'}`,
    ...(credits ? [`Monthly allowance: ${credits.allowance}`] : []),
  ].join('\n');
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// ── Chats: this device only ─────────────────────────────────────────────────

export interface Chat {
  id: string;
  at: string;
  question: string;
  answer: string;
  lang: 'en' | 'ur';
  passages: Passage[];
  cached?: boolean;
  truncated?: boolean;
  refused?: boolean;
}

const MAX_CHATS = 30;
const chatKey = (userId: string) => `lb.assistant.chats.${userId}`;

export function loadChats(userId: string): Chat[] {
  try {
    const raw = window.localStorage.getItem(chatKey(userId));
    const v = raw ? (JSON.parse(raw) as Chat[]) : [];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function saveChats(userId: string, chats: Chat[]): void {
  try {
    if (chats.length) window.localStorage.setItem(chatKey(userId), JSON.stringify(chats.slice(0, MAX_CHATS)));
    else window.localStorage.removeItem(chatKey(userId));
  } catch {
    /* storage full or blocked: the chat still shows until the page closes */
  }
}
