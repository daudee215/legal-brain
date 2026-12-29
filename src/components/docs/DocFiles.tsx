'use client';

import { CloudOff, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { formatBytes, retryUpload, subscribeUploads, uploadState, uploadsVersion } from '../../lib/cloud/storage';
import { docBlob, searchDocs, unreadDocs, type DocSearchHit } from '../../lib/docText';
import { downloadBlob, viewableType } from '../../lib/files';
import { useLang } from '../../lib/i18n';
import { getMode } from '../../lib/store';
import type { DocFile } from '../../types';
import { Badge } from '../ui';

/** Re-render when any upload's state changes. */
export function useUploads(): number {
  return useSyncExternalStore(subscribeUploads, uploadsVersion, () => 0);
}

/** True when the row points at real bytes (on this device or on the chamber server). */
export const hasFile = (d: DocFile) => !!(d.blobKey || d.storagePath);

/** "Uploading 40%" / "Not yet uploaded — will retry" / "Not uploaded" and why (refused) / "Not uploaded yet" (someone else's pending file). */
export function UploadBadge({ doc }: { doc: DocFile }) {
  useUploads();
  const { t } = useLang();
  const st = uploadState(doc);
  if (st?.state === 'uploading')
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-bronze/10 px-2 py-0.5 text-xs text-bronze" data-upload="uploading">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> {t('docs.up.uploading', { n: Math.round(st.progress * 100) })}
      </span>
    );
  if (st?.state === 'pending' && st.refused)
    return (
      <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-normal text-ink-soft" data-upload="refused">
        <Badge tone="bronze">
          <CloudOff className="me-1 inline h-3 w-3" aria-hidden />
          {t('docs.up.refused')}
        </Badge>
        <span>{st.error}</span>
        <button type="button" className="py-1 text-bronze hover:underline" onClick={() => retryUpload(doc.id)}>
          {t('docs.up.again')}
        </button>
      </span>
    );
  if (st?.state === 'pending')
    return (
      <span title={st.error ? t('docs.up.lastTry', { msg: st.error }) : undefined} data-upload="pending">
        <Badge tone="bronze">
          <CloudOff className="me-1 inline h-3 w-3" aria-hidden />
          {t('docs.up.pending')}
        </Badge>
      </span>
    );
  if (getMode() === 'cloud' && doc.blobKey && !doc.storagePath)
    return (
      <span title={t('docs.up.elsewhereHint')} data-upload="elsewhere">
        <Badge>{t('docs.up.elsewhere')}</Badge>
      </span>
    );
  return null;
}

/** Open (new tab) and download a document, from this device or the chamber server. */
export function useDocFile(toast: { show: (m: string) => void }) {
  const [fetching, setFetching] = useState<string | null>(null);
  const { show } = toast;
  const { t } = useLang();

  const blobOf = useCallback(
    async (d: DocFile) => {
      setFetching(d.id);
      try {
        const b = await docBlob(d);
        if (!b) show(t(getMode() === 'cloud' ? 'docs.up.notYet' : 'docs.up.notHere'));
        return b ?? undefined;
      } catch (e) {
        show(e instanceof Error ? e.message : t('docs.up.failed'));
        return undefined;
      } finally {
        setFetching(null);
      }
    },
    [show, t],
  );

  const open = useCallback(
    async (d: DocFile) => {
      // Only PDFs, pictures and plain text open in a tab, always shown as that type; anything else (HTML, SVG...)
      // is downloaded instead, so an uploaded file can never run as code on this site.
      const w = window.open('', '_blank');
      const b = await blobOf(d);
      if (!b) {
        w?.close();
        return;
      }
      const type = viewableType(b.type, d.mime);
      if (!type) {
        w?.close();
        downloadBlob(b, d.name, 'application/octet-stream');
        return;
      }
      const url = URL.createObjectURL(new Blob([b], { type }));
      if (w) w.location.href = url;
      else window.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
    [blobOf],
  );

  const download = useCallback(
    async (d: DocFile) => {
      const b = await blobOf(d);
      if (b) downloadBlob(b, d.name, d.mime);
    },
    [blobOf],
  );

  return { open, download, fetching };
}

// ── Search inside PDFs ───────────────────────────────────────────────────────
/** Above this, fetching the files a search has not read yet waits for the person's word (mobile data costs money). */
const ASK_ABOVE = 20 * 1024 * 1024;

export interface DocSearch {
  /** null until something is typed; then what is found so far. */
  hits: DocSearchHit[] | null;
  /** Files being fetched and read now, or null when the search is complete (or waits for the person, see `ask`). */
  reading: { done: number; total: number } | null;
  /** Files not searched because they are not on this device yet and are big together. */
  ask: { files: number; bytes: number } | null;
  /** Fetch and search those too. */
  readAll: () => void;
}

/** Search inside `docs` as the person types: results from this device at once, then from files it has to fetch first. */
export function useDocSearch(docs: DocFile[], q: string): DocSearch {
  const [found, setFound] = useState<Omit<DocSearch, 'readAll'>>({ hits: null, reading: null, ask: null });
  const [agreed, setAgreed] = useState(false);
  const latest = useRef(docs);
  latest.current = docs;
  // The list is built anew on every render: search again only when a file was really added, removed or uploaded.
  const files = docs.map((d) => `${d.id} ${d.storagePath ?? ''}`).join();

  useEffect(() => {
    if (q.trim().length < 2) {
      setFound({ hits: null, reading: null, ask: null });
      return;
    }
    const stop = new AbortController();
    const run = async () => {
      const inCloud = getMode() === 'cloud';
      const unread = inCloud ? await unreadDocs(latest.current) : [];
      const bytes = unread.reduce((n, d) => n + (d.size ?? d.sizeKb * 1024), 0);
      const ask = bytes > ASK_ABOVE && !agreed ? { files: unread.length, bytes } : null;
      await searchDocs(latest.current, q, {
        fetchMissing: inCloud && !ask,
        signal: stop.signal,
        onUpdate: ({ hits, done, total }) => !stop.signal.aborted && setFound({ hits, reading: done < total ? { done, total } : null, ask }),
      });
    };
    const timer = setTimeout(() => void run().catch(() => {}), 250);
    return () => {
      stop.abort();
      clearTimeout(timer);
    };
  }, [q, files, agreed]);

  return { ...found, readAll: useCallback(() => setAgreed(true), []) };
}

/** Under the results: how far the search has got, or what it has not looked at and why. */
export function DocSearchStatus({ search }: { search: DocSearch }) {
  const { t } = useLang();
  const { reading, ask, readAll } = search;
  if (reading)
    return (
      <p className="inline-flex items-center gap-2 text-sm text-ink-soft" role="status">
        <Loader2 className="h-4 w-4 animate-spin text-bronze" aria-hidden /> {t('docs.find.reading', { n: reading.done + 1, total: reading.total })}
      </p>
    );
  if (ask)
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft" role="status">
        {t('docs.find.ask', { n: ask.files, size: formatBytes(ask.bytes) })}
        <button type="button" className="min-h-11 font-medium text-bronze hover:underline" onClick={readAll}>
          {t('docs.find.readAll')}
        </button>
      </p>
    );
  return null;
}
