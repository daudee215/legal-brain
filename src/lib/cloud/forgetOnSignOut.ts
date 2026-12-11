/**
 * On sign-out, what the signed-in person left in this browser goes too, so the next person on a shared
 * computer sees none of it: their private items, AI chats, personal settings, the chamber's sync notes and
 * downloaded documents with their search text.
 *
 * Anything not yet sent stays, so signing out never loses work: unsent private items, unsent shared changes,
 * and documents still waiting to upload. The device's own practice (used when not signed in), language and
 * theme stay as well.
 */
import { clearAllDocText } from '../docText';
import { clearAllFiles } from '../files';

/** Which browser-storage keys to remove; pure, so it can be tested. */
export function keysToForget(keys: string[], o: { unsentShared: boolean; unsentPrivate: boolean }): string[] {
  return keys.filter(
    (k) =>
      k.startsWith('lb.assistant.chats.') ||
      k.startsWith('lb.me.v1.') ||
      k === 'lb.caselawKeys' ||
      (!o.unsentPrivate && k.startsWith('lb.priv.v1.')) ||
      (!o.unsentShared && (k === 'lb.cloud.meta.v1' || k === 'lb.cloud.cache.v1')),
  );
}

export async function forgetOnSignOut(o: { unsentShared: boolean; unsentPrivate: boolean; pendingUploads: number }) {
  try {
    const ls = window.localStorage;
    for (const k of keysToForget(Object.keys(ls), o)) ls.removeItem(k);
  } catch {
    /* storage unavailable */
  }
  if (o.pendingUploads === 0) await Promise.all([clearAllFiles().catch(() => {}), clearAllDocText().catch(() => {})]);
}
