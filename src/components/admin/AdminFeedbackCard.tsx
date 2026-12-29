'use client';

import { Loader2, MessageSquarePlus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { friendlyError } from '../../lib/cloud/client';
import { adminFeedback, adminSetFeedback, type AdminFeedback, type FeedbackStatus } from '../../lib/cloud/feedback';
import { btn, Card, CardTitle, inputCls } from '../ui';

const KIND: Record<string, string> = { problem: 'Problem', idea: 'Idea', question: 'Question' };
const when = (iso: string) => new Date(iso).toLocaleString('en-PK', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Operator: what lawyers reported or asked for, with a reply they see in the same form. */
export function AdminFeedbackCard() {
  const [items, setItems] = useState<AdminFeedback[]>([]);
  const [show, setShow] = useState<'open' | 'all'>('open');
  /** Only what was typed here and not saved yet; everything else shows the saved reply. */
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setErr('');
    try {
      const list = await adminFeedback(show);
      setItems(list);
      setMissing(false);
    } catch (e) {
      const m = friendlyError(e);
      if (/admin_feedback|function|schema cache/i.test(m)) setMissing(true);
      else setErr(m);
    } finally {
      setBusy(false);
    }
  }, [show]);

  useEffect(() => {
    void load();
  }, [load]);

  const set = async (f: AdminFeedback, status: FeedbackStatus) => {
    setErr('');
    try {
      const sent = drafts[f.id] ?? f.reply;
      await adminSetFeedback(f.id, status, sent);
      setDrafts(({ [f.id]: typed, ...rest }) => (typed === undefined || typed === sent ? rest : { ...rest, [f.id]: typed }));
      setItems((all) => all.map((x) => (x.id === f.id ? { ...x, reply: sent } : x)));
      await load();
    } catch (e) {
      setErr(friendlyError(e));
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle>
          <MessageSquarePlus className="me-2 inline h-5 w-5 text-bronze" aria-hidden />
          Feedback from lawyers
        </CardTitle>
        <div className="flex items-center gap-2 text-sm">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-label="Loading" />}
          <select
            className="rounded-lg border border-line bg-paper px-2 py-1"
            value={show}
            onChange={(e) => setShow(e.target.value as 'open' | 'all')}
            aria-label="Show"
          >
            <option value="open">Not done</option>
            <option value="all">All</option>
          </select>
        </div>
      </div>
      {missing ? (
        <p className="mt-3 text-sm text-ink-soft">
          Not switched on yet: run <code>supabase/feedback.sql</code> once in the Supabase SQL editor.
        </p>
      ) : items.length === 0 ? (
        <p className="mt-3 text-sm text-ink-soft">{show === 'open' ? 'Nothing waiting.' : 'No messages yet.'}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {items.map((f) => (
            <li key={f.id} className="rounded-xl border border-line p-3">
              <p className="text-xs text-ink-soft">
                <span className={`me-1 rounded px-1.5 py-0.5 font-medium ${f.kind === 'problem' ? 'bg-danger/10 text-danger' : 'bg-bronze/10 text-bronze'}`}>
                  {KIND[f.kind] ?? f.kind}
                </span>
                {when(f.at)} · {f.name || 'Unnamed'} {f.email && `<${f.email}>`} {f.chamber && `· ${f.chamber}`} {f.page && `· ${f.page}`} · {f.status}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm">{f.message}</p>
              <textarea
                rows={2}
                className={`${inputCls} mt-2`}
                placeholder="Reply (the lawyer sees it next time they open the form)"
                value={drafts[f.id] ?? f.reply}
                onChange={(e) => setDrafts((d) => ({ ...d, [f.id]: e.target.value }))}
                aria-label={`Reply to message ${f.id}`}
              />
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className={btn.ghost} onClick={() => void set(f, 'seen')}>
                  Save, mark read
                </button>
                <button type="button" className={btn.primary} onClick={() => void set(f, 'done')}>
                  Save, mark done
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {err && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {err}
        </p>
      )}
    </Card>
  );
}
