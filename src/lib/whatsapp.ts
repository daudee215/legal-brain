/**
 * One-tap WhatsApp sharing (wa.me links) until the WhatsApp Business API arrives in Phase 2.
 */
import type { MsgLang } from '../types';
import { formatPk, formatPkIn } from './dates';

/** '0300-1234567' / '+92 300 1234567' / '3001234567' → '923001234567'; null when it isn't a usable number. */
export function toWaNumber(phone?: string | null): string | null {
  let d = (phone ?? '').replace(/\D/g, '');
  if (d.startsWith('0092')) d = d.slice(2);
  else if (d.startsWith('0')) d = `92${d.slice(1)}`;
  else if (d.length === 10 && d.startsWith('3')) d = `92${d}`;
  if (!d.startsWith('92') || d.length < 11 || d.length > 13) return null;
  return d;
}

/** wa.me link to the number, or the "choose a chat" picker when there is no number. */
export function waLink(phone: string | null | undefined, text: string): string {
  const n = toWaNumber(phone);
  return `https://wa.me/${n ?? ''}?text=${encodeURIComponent(text)}`;
}

export interface OutcomeMsg {
  clientName?: string;
  caseTitle: string;
  caseNo?: string;
  court?: string;
  /** e.g. 'Adjourned', 'Arguments heard' */
  happened: string;
  nextDate?: string;
  result?: string;
  /** Default 'both': English, then the same in Urdu. */
  lang?: MsgLang;
}

/** What the outcome dialog records, said in Urdu; anything else (typed by the lawyer) is kept as written. */
export const HAPPENED_UR: Record<string, string> = {
  Adjourned: 'سماعت ملتوی ہو گئی',
  'Arguments heard': 'دلائل سنے گئے',
  'Evidence recorded': 'شہادت قلمبند ہوئی',
  Reserved: 'فیصلہ محفوظ کر لیا گیا',
  Decided: 'فیصلہ سنا دیا گیا',
  Disposed: 'کیس نمٹا دیا گیا',
  'Notice issued': 'نوٹس جاری ہوا',
  'Proxy/adjournment sought': 'التوا کی درخواست دی گئی',
  'Hearing held': 'سماعت ہوئی',
};

function outcomeUrdu(m: OutcomeMsg, first?: string): string[] {
  const ref = [m.caseNo, m.court].filter(Boolean).join('، ');
  const lines = [
    `السلام علیکم${first ? ` ${first}` : ''}،`,
    `آپ کے کیس ${m.caseTitle}${ref ? ` (${ref})` : ''} کی آج کی کارروائی:`,
    `${HAPPENED_UR[m.happened] ?? m.happened}۔`,
  ];
  if (m.result?.trim()) lines.push(`نتیجہ: ${m.result.trim()}`);
  if (m.nextDate) lines.push(`اگلی تاریخ: ${formatPkIn(m.nextDate, 'ur')}`);
  else if (!m.result?.trim()) lines.push('تفصیل کے لیے رابطہ کریں۔');
  return lines;
}

/** Update for the client after a hearing, in the client's message language (default English, then Urdu). */
export function outcomeMessage(m: OutcomeMsg): string {
  const first = m.clientName?.trim().split(/\s+/)[0];
  const ref = [m.caseNo, m.court].filter(Boolean).join(', ');
  const lang = m.lang ?? 'both';
  if (lang === 'ur') return outcomeUrdu(m, first).join('\n');
  const lines = [
    `Assalam-o-Alaikum${first ? ` ${first}` : ''},`,
    `Update on your case: ${m.caseTitle}${ref ? ` (${ref})` : ''}.`,
    `Today: ${m.happened}.`,
  ];
  if (m.result?.trim()) lines.push(`Result: ${m.result.trim()}.`);
  if (m.nextDate) lines.push(`Next date: ${formatPk(m.nextDate)}.`);
  if (lang === 'both') lines.push('', ...outcomeUrdu(m).slice(1));
  return lines.join('\n');
}

export interface BriefingRow {
  title: string;
  caseNo?: string;
  court: string;
  time: string;
  courtRoom?: string;
  srNo?: number;
}

/** The whole day's list as plain text, for the chamber's WhatsApp group. */
export function briefingMessage(dayKey: string, rows: BriefingRow[]): string {
  const head = `Cause list — ${formatPk(dayKey)}`;
  if (rows.length === 0) return `${head}\nNo hearings listed.`;
  const body = rows.map((r, i) => {
    const where = r.courtRoom || r.srNo ? ` · Ct ${r.courtRoom ?? '—'}, Sr. ${r.srNo ?? '—'}` : '';
    return `${i + 1}. ${r.time} · ${r.court} — ${r.title}${r.caseNo ? ` (${r.caseNo})` : ''}${where}`;
  });
  return [head, `${rows.length} hearing${rows.length === 1 ? '' : 's'}`, '', ...body].join('\n');
}
