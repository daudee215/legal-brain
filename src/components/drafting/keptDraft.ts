/**
 * What is typed on the Drafting pages is kept on this device as it is typed, so the app lock, a reload or leaving the
 * page does not lose it. Nothing here is sent anywhere.
 *
 * Signed in, it is under the person's own keys, which signing out removes (lib/cloud/forgetOnSignOut.ts). For the
 * device's own practice it is kept apart, because signing out of a chamber leaves that practice alone.
 */
import { getDb, getMode } from '../../lib/store';

export interface Kept<T> {
  /** When it was last typed in (ISO). */
  at: string;
  v: T;
}

/** The storage key for one template's draft (or one template being made). */
export function keptKey(slot: string): string {
  return getMode() === 'cloud' ? `lb.me.v1.${getDb().me.id}.draft.${slot}` : `lb.draft.v1.local.${slot}`;
}

export function readKept<T>(key: string): Kept<T> | null {
  try {
    const k = JSON.parse(window.localStorage.getItem(key) ?? 'null') as Kept<T> | null;
    return k && typeof k.at === 'string' && k.v && typeof k.v === 'object' ? k : null;
  } catch {
    return null;
  }
}

/** False when this device has no room (or storage is blocked), so the page can say so. */
export function keep<T>(key: string, v: T): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify({ at: new Date().toISOString(), v } satisfies Kept<T>));
    return true;
  } catch {
    return false;
  }
}

export function dropKept(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* storage unavailable: nothing was kept */
  }
}
