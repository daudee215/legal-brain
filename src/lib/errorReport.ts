/**
 * Tell the operator when something breaks, without sending anything private.
 * A report holds the page path (never the query string: status links carry secret tokens there),
 * the error message and stack with emails, phone and long numbers masked, the browser, and the build.
 * Stored by report_error() in supabase/admin.sql, read on /app/admin/.
 */
import { cloudEnabled, supabase } from './cloud/client';

export const RELEASE = process.env.NEXT_PUBLIC_RELEASE ?? 'dev';

/** Mask things that could identify a person or a client in an error message. */
export function scrub(s: string): string {
  return s
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]')
    .replace(/(\+?92|0)3\d{2}[\s-]?\d{7}/g, '[phone]')
    .replace(/\b\d{5}-?\d{7}-?\d\b/g, '[cnic]')
    .replace(/\b\d{6,}\b/g, '[number]')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[token]');
}

/** Path only, no query or hash. */
export function pageOf(href: string): string {
  try {
    return new URL(href).pathname;
  } catch {
    return '';
  }
}

export type Report = { page: string; message: string; stack: string; agent: string; release: string };

export function buildReport(err: unknown, href: string, agent: string): Report {
  const e = err as { message?: unknown; stack?: unknown } | null;
  const message = typeof e?.message === 'string' ? e.message : typeof err === 'string' ? err : String(err);
  const stack = typeof e?.stack === 'string' ? e.stack : '';
  return {
    page: pageOf(href),
    message: scrub(message).slice(0, 500),
    stack: scrub(stack).slice(0, 3000),
    agent: agent.slice(0, 300),
    release: RELEASE,
  };
}

/** Errors that are not ours to fix: network blips, browser extensions, cancelled loads. */
export function isNoise(r: Report): boolean {
  return (
    !r.message ||
    /^Script error\.?$/i.test(r.message) ||
    /ResizeObserver loop|Failed to fetch|NetworkError|Load failed|AbortError|The operation was aborted|cancelled/i.test(r.message) ||
    /chrome-extension:|moz-extension:|safari-extension:/i.test(r.stack)
  );
}

const sent = new Set<string>();

export async function reportError(err: unknown): Promise<void> {
  if (!cloudEnabled || typeof window === 'undefined') return;
  const r = buildReport(err, window.location.href, navigator.userAgent);
  if (isNoise(r)) return;
  const key = `${r.page}|${r.message}`;
  if (sent.has(key) || sent.size > 30) return; // once per error per page load, and never a flood
  sent.add(key);
  try {
    await supabase().rpc('report_error', { p_page: r.page, p_message: r.message, p_stack: r.stack, p_agent: r.agent, p_release: r.release });
  } catch {
    /* reporting must never cause its own error */
  }
}

let installed = false;
export function installErrorReporting() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (ev) => void reportError(ev.error ?? ev.message));
  window.addEventListener('unhandledrejection', (ev) => void reportError(ev.reason));
}
