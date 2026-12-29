/**
 * File bytes (PDFs, photos) kept on this device in IndexedDB. The practice data only stores the key.
 * In a cloud chamber this is the cache: lib/cloud/storage.ts also keeps each file in Supabase Storage
 * and fills this cache when a file is first opened on another device.
 */
import { createStore, del, delMany, get, keys, set } from 'idb-keyval';
import { uid } from './store';

let store: ReturnType<typeof createStore> | null = null;
function s() {
  if (!store) store = createStore('legal-brain', 'files');
  return store;
}

export async function putFile(blob: Blob): Promise<string> {
  const key = uid('file');
  await set(key, blob, s());
  return key;
}

/** Store bytes under a known key (a file downloaded from the chamber, cached under its synced key). */
export async function putFileAt(key: string, blob: Blob): Promise<void> {
  await set(key, blob, s());
}

export async function getFile(key: string): Promise<Blob | undefined> {
  return get<Blob>(key, s());
}

/** Remove the files on this device whose key `goes` picks (signing out, see lib/cloud/forgetOnSignOut.ts). */
export async function deleteFilesWhere(goes: (key: string) => boolean): Promise<void> {
  await delMany((await keys<string>(s())).filter(goes), s());
}

export async function deleteFile(key: string): Promise<void> {
  await del(key, s());
}

/** Trigger a browser download of bytes or a blob. */
export function downloadBlob(data: Blob | Uint8Array, filename: string, mime = 'application/pdf') {
  const blob = data instanceof Blob ? data : new Blob([data as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * File types that are safe to show in a browser tab. Anything else (HTML, SVG, scripts, unknown) is downloaded
 * instead: opened in a tab on our own site, an HTML or SVG file could run code as the person who opened it.
 */
const VIEWABLE = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'text/plain']);

/**
 * The type to show a file as in a new tab, or null when it must be downloaded instead. The file is always shown
 * as the type returned here (never as whatever it claims), so a page disguised as a PDF just fails to open.
 */
export function viewableType(...types: (string | undefined | null)[]): string | null {
  for (const t of types) {
    const base = (t ?? '').split(';')[0].trim().toLowerCase();
    if (VIEWABLE.has(base)) return base;
  }
  return null;
}
