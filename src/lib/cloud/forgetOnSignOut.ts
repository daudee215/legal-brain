/**
 * On sign-out, what the signed-in person left in this browser goes too, so the next person on a shared
 * computer sees none of it: their private items, AI chats, personal settings, the chamber's sync notes,
 * downloaded documents with their search text, and the judgments kept for reading without signal.
 *
 * Anything not yet sent stays, so signing out never loses work: unsent private items, unsent shared changes
 * (put aside for this person by stopSync, see lib/cloud/sync.ts), and documents that are not on the server.
 * The device's own practice (used when not signed in) with its files, language and theme stay as well.
 */
import type { DocFile } from '../../types';
import { deleteDocTextWhere } from '../docText';
import { deleteFilesWhere } from '../files';
import { privateDocsHere, privateUnsentAt } from '../privateData';
import { damagedSave, devicePractice, dropDevicePractice, getMode } from '../store';
import { cacheKey, dropPendingOf, pendingOps } from './storage';
import { savedDocs } from './sync';

/** Which browser-storage keys to remove; pure, so it can be tested. `unsent` says whether a private copy has something not yet sent. */
export function keysToForget(keys: string[], unsent: (privateKey: string) => boolean): string[] {
  return keys.filter(
    (k) =>
      k.startsWith('lb.assistant.chats.') ||
      (k.startsWith('lb.me.v1.') && k !== 'lb.me.v1.local') || // "local" is the device's own, from when nobody is signed in
      k === 'lb.caselawKeys' ||
      (k.startsWith('lb.priv.v1.') && !unsent(k)) ||
      k === 'lb.cloud.meta.v1' ||
      k === 'lb.cloud.cache.v1',
  );
}

export interface FilesLeft {
  /** Files with no copy anywhere else. */
  keep: Set<string>;
  /** Files the server certainly has. */
  sent: Set<string>;
  /** False when a waiting upload does not say which file it is about (an old entry): then only `sent` files may go. */
  sure: boolean;
}

/**
 * Which files on this device must stay when someone signs out: those of the device's own practice, those waiting to
 * upload (whoever's they are) and any other document the server has no copy of. Ask while the chamber is still open.
 * null when that cannot be told: then no file may be deleted.
 */
export function filesToKeep(): FilesLeft | null {
  const own = devicePractice();
  if (own === null || damagedSave()) return null;
  // The chamber on screen (on the log-in pages: the copy saved by an earlier visit), unsent work and all private copies on this device.
  const docs: DocFile[] = [...savedDocs(), ...privateDocsHere()];
  const keep = new Set((own?.docs ?? []).map(cacheKey));
  const sent = new Set<string>();
  for (const d of docs) (d.storagePath ? sent : keep).add(cacheKey(d));
  let sure = true;
  for (const op of pendingOps()) {
    if (op.op !== 'upload') continue;
    const doc = docs.find((d) => d.id === op.docId);
    if (doc?.storagePath && !op.private) continue; // it arrived (a shared row cannot say so for a private file)
    const key = op.blobKey ?? (doc && cacheKey(doc));
    if (key) keep.add(key);
    else sure = false;
  }
  return { keep, sent, sure };
}

async function forgetFiles(files: FilesLeft | null) {
  if (!files) return;
  const goes = (key: string) => !files.keep.has(key) && (files.sure || files.sent.has(key));
  await Promise.all([deleteFilesWhere(goes).catch(() => {}), deleteDocTextWhere(goes).catch(() => {})]);
}

/** The judgments public/sw.js keeps for reading without signal: they show what the person was working on. */
async function forgetJudgments() {
  if (typeof caches !== 'undefined') await caches.delete('wakeel-judgments').catch(() => false);
}

/** `files` comes from filesToKeep(), asked before the chamber was closed. */
export async function forgetOnSignOut(files: FilesLeft | null) {
  try {
    const ls = window.localStorage;
    for (const k of keysToForget(Object.keys(ls), privateUnsentAt)) ls.removeItem(k);
  } catch {
    /* storage unavailable */
  }
  await forgetJudgments();
  await forgetFiles(files);
}

/**
 * Delete the uploaded files on this device that no list here needs any more, with their search text (after "Start
 * fresh"). Files waiting to be sent stay, whoever's they are.
 */
export const forgetUnlistedFiles = () => forgetFiles(filesToKeep());

/** Remove the old copy of a practice that was moved into an account. Its files are the chamber's now, and go when it is closed. */
export async function forgetMovedCopy() {
  dropDevicePractice();
  try {
    window.localStorage.removeItem('lb.moved.v1');
  } catch {
    /* storage unavailable */
  }
  if (getMode() !== 'cloud') await forgetUnlistedFiles();
}

/**
 * After an account is deleted (and signed out): everything of that person on this device goes, sent or not, because it
 * can never be sent. What other people have waiting here stays. `everything` also removes the practice saved only on
 * this device, with its settings.
 */
export async function forgetAccount(userId: string, everything: boolean) {
  try {
    const ls = window.localStorage;
    const personal = (k: string) => k.startsWith('lb.priv.v1.') || k.startsWith('lb.cloud.unsent.v1.');
    for (const k of Object.keys(ls)) {
      if (!k.startsWith('lb.') || k === 'lb.files.pending.v1') continue;
      if (`${k}.`.includes(`.${userId}.`) || (everything && !personal(k))) ls.removeItem(k);
    }
  } catch {
    /* storage unavailable */
  }
  dropPendingOf(userId);
  await forgetJudgments();
  await forgetFiles(filesToKeep());
}
