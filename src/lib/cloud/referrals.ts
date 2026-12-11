/**
 * Referral credits (supabase/referrals.sql): a senior shares wakeelpropk.com/signup/?ref=CODE; when a chamber that
 * signed up with it has its first payment approved, the senior's chamber gets a free month.
 *
 * The code is remembered on this device from the moment the link is opened, so it survives the visitor looking
 * around first, and is claimed right after their chamber is created. A claim never makes sign-up fail.
 */
import { supabase } from './client';

const KEY = 'lb.ref';
const KEEP_DAYS = 30;
const CODE = /^[A-F0-9]{8}$/;

export interface Referrals {
  code: string;
  /** Chambers that signed up with the link. */
  joined: number;
  /** Of those, how many have paid. */
  paid: number;
  months: number;
  /** Free days earned in all (a month is 30). */
  days?: number;
}

export function cleanCode(x: string | null | undefined): string | null {
  const c = (x ?? '').trim().toUpperCase();
  return CODE.test(c) ? c : null;
}

/** Keep the ?ref= code of the page being opened, if it has one. */
export function rememberReferral(search: string = typeof window === 'undefined' ? '' : window.location.search) {
  const code = cleanCode(new URLSearchParams(search).get('ref'));
  if (!code) return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }));
  } catch {
    /* storage blocked: no referral */
  }
}

export function pendingReferral(): string | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as { code?: string; at?: number } | null;
    if (!v || !v.at || Date.now() - v.at > KEEP_DAYS * 86_400_000) return null;
    return cleanCode(v.code);
  } catch {
    return null;
  }
}

/** After creating a chamber: record who referred it. Quietly does nothing when there is no code or it is refused. */
export async function claimPendingReferral(chamberId: string): Promise<boolean> {
  const code = pendingReferral();
  if (!code) return false;
  try {
    const { data, error } = await supabase().rpc('claim_referral', { p_chamber: chamberId, p_code: code });
    if (error) return false; // includes a server without referrals.sql
    window.localStorage.removeItem(KEY);
    return data === true;
  } catch {
    return false;
  }
}

/** The senior's link code and what it has earned, or null when the server has no referrals yet. */
export async function myReferrals(chamberId: string): Promise<Referrals | null> {
  const { data, error } = await supabase().rpc('my_referrals', { p_chamber: chamberId });
  if (error) {
    if ((error as { code?: string }).code === 'PGRST202') return null;
    throw error;
  }
  return data as Referrals;
}

export function referralLink(code: string, origin: string = typeof window === 'undefined' ? 'https://wakeelpropk.com' : window.location.origin): string {
  return `${origin}/signup/?ref=${code}`;
}
