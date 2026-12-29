'use client';

import { Check, FileText, Library, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { contributions, REWARD, type Contribution } from '../../lib/cloud/contributions';
import { formatBytes } from '../../lib/cloud/storage';
import { formatDate } from '../../lib/dates';
import { Badge, btn, Card, CardTitle, inputCls } from '../ui';
import { openContribution } from './Contribute';

const BASIS: Record<Contribution['basis'], string> = {
  publicRecord: 'Court record',
  government: 'Government publication',
  publicDomain: 'Public domain',
  open: 'Open licence',
};

/**
 * Operator panel: library uploads waiting for review. Open the PDF, check it is free to share, then publish it
 * (the uploader gets bonus AI credits) or turn it down with a reason the uploader will see. Below them, what is
 * published, to take down after a complaint.
 */
export function AdminLibraryCard() {
  const [rows, setRows] = useState<Contribution[] | null>(null);
  const [published, setPublished] = useState<Contribution[]>([]);
  const [missing, setMissing] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(() => {
    contributions()
      .queue()
      .then((q) => {
        setRows(q);
        setMissing(false);
      })
      .catch(() => setMissing(true));
    contributions()
      .published()
      .then(setPublished)
      .catch(() => setPublished([]));
  }, []);
  useEffect(load, [load]);
  const done = (m: string) => {
    setMsg(m);
    setErr('');
    load();
  };
  const fail = (m: string) => {
    setErr(m);
    setMsg('');
  };

  return (
    <Card>
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <Library className="h-4 w-4 text-bronze" aria-hidden /> Library uploads to review{rows ? ` (${rows.length})` : ''}
        </span>
      </CardTitle>
      {missing ? (
        <p className="mt-3 text-sm text-ink-soft">Run supabase/contributions.sql in Supabase to switch on library uploads.</p>
      ) : rows === null ? (
        <p className="mt-3 text-sm text-ink-soft">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-ink-soft">Nothing waiting.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line text-sm" data-testid="admin-library-queue">
          {rows.map((c) => (
            <ReviewRow key={c.id} c={c} onDone={done} onError={fail} />
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-ink-soft">
        Publish only court judgments, government publications, public-domain books and openly licensed works. Never textbooks, commentaries or law reports.
      </p>
      {published.length > 0 && (
        <details className="mt-4 border-t border-line pt-3 text-sm">
          <summary className="cursor-pointer font-medium">Published uploads ({published.length})</summary>
          <ul className="mt-2 max-h-96 divide-y divide-line overflow-y-auto" data-testid="admin-library-published">
            {published.map((c) => (
              <PublishedRow key={c.id} c={c} onDone={done} onError={fail} />
            ))}
          </ul>
        </details>
      )}
      {msg && (
        <p role="status" className="mt-2 text-sm text-ok">
          {msg}
        </p>
      )}
      {err && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {err}
        </p>
      )}
    </Card>
  );
}

function PublishedRow({ c, onDone, onError }: { c: Contribution; onDone: (m: string) => void; onError: (m: string) => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  async function takeDown() {
    if (!reason.trim()) return onError('Write a reason for taking it down first.');
    setBusy(true);
    try {
      await contributions().unpublish(c.id, reason.trim());
      onDone(
        `Took down "${c.title}". Its PDF is still stored and its uploader can open it. For a copyright or privacy complaint, also delete ${c.filePath} from the library-uploads bucket in Supabase Storage.`,
      );
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-wrap items-end justify-between gap-2 py-3">
      <div className="min-w-0">
        <p className="font-medium">{c.title}</p>
        <p className="text-xs text-ink-soft">
          {c.kind} · {c.issuer || '—'}
          {c.year ? ` · ${c.year}` : ''} · {c.reviewedAt ? formatDate(c.reviewedAt.slice(0, 10)) : ''}
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs">
          <span className="mb-1 block">Reason (the uploader sees it)</span>
          <input className={inputCls} value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} aria-label={`Reason for taking down ${c.title}`} />
        </label>
        <button type="button" className={btn.ghost} disabled={busy} onClick={() => void takeDown()}>
          <Trash2 className="h-4 w-4" aria-hidden /> Take down
        </button>
      </div>
    </li>
  );
}

function ReviewRow({ c, onDone, onError }: { c: Contribution; onDone: (m: string) => void; onError: (m: string) => void }) {
  const [credits, setCredits] = useState(String(REWARD[c.kind]));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function decide(approve: boolean) {
    if (!approve && !note.trim()) return onError('Write a reason for the uploader first.');
    const n = Number(credits);
    if (approve && (!Number.isInteger(n) || n < 0 || n > 1000)) return onError('Credits must be a whole number from 0 to 1000.');
    setBusy(true);
    try {
      await contributions().review(c.id, approve, note.trim(), approve ? n : undefined);
      onDone(approve ? `Published "${c.title}" and gave ${n} credits.` : `Turned down "${c.title}".`);
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="py-3" data-testid="admin-library-row">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium">{c.title}</p>
          <p className="text-xs text-ink-soft">
            {c.kind} · {c.issuer || '—'}
            {c.year ? ` · ${c.year}` : ''} · {formatBytes(c.fileBytes)} · {c.email ?? ''} · {c.createdAt ? formatDate(c.createdAt.slice(0, 10)) : ''}
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            <Badge tone="neutral">{BASIS[c.basis]}</Badge>
            {c.sourceUrl && (
              <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-bronze underline">
                Source link
              </a>
            )}
          </div>
          {c.note && <p className="mt-1 text-xs">Uploader&apos;s note: {c.note}</p>}
        </div>
        <button
          type="button"
          className={btn.ghost}
          onClick={() => void openContribution(c).catch((e) => onError(e instanceof Error ? e.message : String(e)))}
        >
          <FileText className="h-4 w-4" aria-hidden /> Open PDF
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <label className="text-xs">
          <span className="mb-1 block">Credits</span>
          <input className={`${inputCls} w-24`} inputMode="numeric" value={credits} onChange={(e) => setCredits(e.target.value)} aria-label={`Credits for ${c.title}`} />
        </label>
        <label className="min-w-[12rem] flex-1 text-xs">
          <span className="mb-1 block">Note to uploader (needed to turn down)</span>
          <input className={inputCls} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} aria-label={`Note to uploader about ${c.title}`} />
        </label>
        <button type="button" className={btn.primary} disabled={busy} onClick={() => void decide(true)}>
          <Check className="h-4 w-4" aria-hidden /> Publish
        </button>
        <button type="button" className={btn.ghost} disabled={busy} onClick={() => void decide(false)}>
          <X className="h-4 w-4" aria-hidden /> Turn down
        </button>
      </div>
    </li>
  );
}
