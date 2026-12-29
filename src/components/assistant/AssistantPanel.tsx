'use client';

import { BookOpen, Gavel, Loader2, Mail, RefreshCw, Send, Sparkles, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  hasDisclaimer,
  isCacheable,
  loadChats,
  parseAnswer,
  requestCreditsMailto,
  saveChats,
  shortCitation,
  totalCredits,
  type AssistantBackend,
  type Chat,
  type Credits,
  type Inline,
  type Passage,
} from '../../lib/assistant';
import { useLang } from '../../lib/i18n';
import { Badge, btn, Card, EmptyState, inputCls } from '../ui';

type Phase = 'checking' | 'ready' | 'setup';
type Note = '' | 'error' | 'lost' | 'offline' | 'signedOut' | 'refused' | 'truncated';

function Parts({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((x, i) =>
        x.t === 'text' ? (
          <span key={i}>{x.s}</span>
        ) : x.t === 'bold' ? (
          <strong key={i}>{x.s}</strong>
        ) : (
          <Link
            key={i}
            href={x.p.href}
            title={x.p.citation}
            dir="ltr"
            className="mx-0.5 inline-block rounded border border-bronze/40 px-1.5 py-0.5 align-baseline text-xs font-semibold text-ink underline-offset-2 hover:underline"
          >
            {shortCitation(x.p)}
          </Link>
        ),
      )}
    </>
  );
}

function Answer({ chat }: { chat: Chat }) {
  const { t } = useLang();
  const blocks = parseAnswer(chat.answer, chat.passages);
  const items: React.ReactNode[] = [];
  let list: React.ReactNode[] = [];
  const flush = () => {
    if (list.length) items.push(<ul key={`ul${items.length}`} className="list-disc space-y-1 ps-5">{list}</ul>);
    list = [];
  };
  blocks.forEach((b, i) => {
    if (b.t === 'li')
      list.push(
        <li key={i}>
          <Parts parts={b.parts} />
        </li>,
      );
    else {
      flush();
      items.push(
        <p key={i}>
          <Parts parts={b.parts} />
        </p>,
      );
    }
  });
  flush();
  return (
    <div dir={chat.lang === 'ur' ? 'rtl' : 'ltr'} lang={chat.lang} className={`space-y-2 text-sm ${chat.lang === 'ur' ? 'leading-loose' : 'leading-relaxed'}`} style={chat.lang === 'ur' ? { fontFamily: 'var(--urdu)' } : undefined}>
      {items}
      {!hasDisclaimer(chat.answer) && <p className="text-xs text-ink-soft">{t('assistant.disclaimer')}</p>}
    </div>
  );
}

function SourceList({ passages }: { passages: Passage[] }) {
  const { t } = useLang();
  return (
    <ul className="mt-1 space-y-1 text-sm">
      {passages.map((p) => (
        <li key={p.tag} className="flex items-start gap-2">
          {p.kind === 'judgment' ? <Gavel className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bronze" aria-hidden /> : <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bronze" aria-hidden />}
          <span>
            <span className="sr-only">{t(`assistant.kind.${p.kind}`)}: </span>
            <Link href={p.href} className="text-ink hover:text-bronze hover:underline" dir="ltr">
              {p.citation}
            </Link>
          </span>
        </li>
      ))}
    </ul>
  );
}

function ChatCard({ chat }: { chat: Chat }) {
  const { t } = useLang();
  // Only what the answer cites is a source; the rest of what was found is listed apart.
  const cited = new Set(parseAnswer(chat.answer, chat.passages).flatMap((b) => b.parts.flatMap((x) => (x.t === 'cite' ? [x.p.tag] : []))));
  const used = chat.passages.filter((p) => cited.has(p.tag));
  const unused = chat.passages.filter((p) => !cited.has(p.tag));
  return (
    <Card>
      <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{t('assistant.you')}</p>
      <p className="mt-1 font-medium" dir="auto">
        {chat.question}
      </p>
      <div className="mt-4 border-t border-line pt-4">
        {chat.refused ? <p className="text-sm text-ink-soft">{t('assistant.refused')}</p> : <Answer chat={chat} />}
        {chat.truncated && <p className="mt-2 text-xs text-ink-soft">{t('assistant.truncated')}</p>}
        {chat.cached && (
          <p className="mt-2">
            <Badge tone="ok">{t('assistant.cached')}</Badge>
          </p>
        )}
      </div>
      {!chat.refused && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{t('assistant.sources')}</p>
          {used.length > 0 ? <SourceList passages={used} /> : <p className="mt-1 text-xs text-ink-soft">{t(unused.length ? 'assistant.notCited' : 'assistant.noSources')}</p>}
        </div>
      )}
      {unused.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-soft">{t('assistant.unusedSources')}</p>
          <SourceList passages={unused} />
        </div>
      )}
    </Card>
  );
}

/**
 * The assistant itself. `backend` is the Edge Function (or a fake in tests); `signedIn` comes from the cloud state.
 * Names from the person's own practice keep a question out of the shared answer cache.
 */
export function AssistantPanel({
  backend,
  signedIn,
  email = '',
  names = [],
}: {
  backend: AssistantBackend;
  signedIn: 'loading' | 'yes' | 'no';
  email?: string;
  names?: string[];
}) {
  const { t, lang } = useLang();
  const [phase, setPhase] = useState<Phase>('checking');
  const [credits, setCredits] = useState<Credits | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [chats, setChats] = useState<Chat[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>('');

  const check = useCallback(async () => {
    setPhase('checking');
    setNote('');
    const [id, r] = await Promise.all([backend.userId(), backend.status()]);
    setUserId(id);
    if (id) setChats(loadChats(id));
    if (r.kind === 'ok' || r.kind === 'no_credits') {
      setCredits(r.credits);
      setPhase('ready');
    } else if (r.kind === 'signed_out') {
      setNote('signedOut');
      setPhase('ready');
    } else if (r.kind === 'offline') {
      setNote('offline');
      setPhase('ready');
    } else setPhase('setup');
  }, [backend]);

  useEffect(() => {
    if (signedIn === 'yes') void check();
  }, [signedIn, check]);

  const out = credits !== null && totalCredits(credits) <= 0;

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (q.length < 3 || busy || out) return;
    setBusy(true);
    setNote('');
    try {
      const passages = await backend.retrieve(q).catch(() => []);
      const r = await backend.ask(q, passages, isCacheable(q, names));
      if (r.kind === 'not_configured' || (r.kind === 'unreachable' && !credits)) return setPhase('setup');
      if (r.kind === 'unreachable') return setNote('lost'); // the assistant has answered before: only the connection dropped
      if (r.kind === 'no_credits') return setCredits(r.credits);
      if (r.kind === 'signed_out' || r.kind === 'offline') return setNote(r.kind === 'offline' ? 'offline' : 'signedOut');
      if (r.kind === 'error') {
        if (r.credits) setCredits(r.credits);
        return setNote('error');
      }
      setCredits(r.credits);
      const chat: Chat = {
        id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        at: new Date().toISOString(),
        question: q,
        answer: r.answer ?? '',
        lang: r.lang ?? 'en',
        passages: r.used ? passages.filter((p) => r.used!.includes(p.tag)) : passages,
        cached: r.cached,
        truncated: r.truncated,
        refused: r.refused,
      };
      const next = [chat, ...chats];
      setChats(next);
      if (userId) saveChats(userId, next);
      setQuestion('');
    } finally {
      setBusy(false);
    }
  };

  const clear = () => {
    setChats([]);
    if (userId) saveChats(userId, []);
  };

  if (signedIn === 'no') {
    return (
      <EmptyState
        title={t('assistant.signIn.title')}
        body={t('assistant.signIn.body')}
        action={
          <Link href="/login/" className={btn.primary}>
            {t('assistant.signIn.button')}
          </Link>
        }
      />
    );
  }
  if (signedIn === 'loading' || phase === 'checking') {
    return (
      <p className="flex items-center gap-2 text-sm text-ink-soft" role="status">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t('assistant.loading')}
      </p>
    );
  }
  if (phase === 'setup') {
    return (
      <EmptyState
        title={t('assistant.setup.title')}
        body={t('assistant.setup.body')}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/app/case-law/" className={btn.ghost}>
              <Gavel className="h-4 w-4" aria-hidden /> {t('nav./app/case-law/')}
            </Link>
            <Link href="/app/laws/" className={btn.ghost}>
              <BookOpen className="h-4 w-4" aria-hidden /> {t('nav./app/laws/')}
            </Link>
            <button type="button" className={btn.ghost} onClick={() => void check()}>
              <RefreshCw className="h-4 w-4" aria-hidden /> {t('assistant.retry')}
            </button>
          </div>
        }
      />
    );
  }

  const when = credits?.resetsAt
    ? new Date(credits.resetsAt).toLocaleDateString(lang === 'ur' ? 'ur-PK' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' })
    : '';
  const left = credits ? totalCredits(credits) : 0;

  return (
    <div className="space-y-5">
      {credits && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="ai-credits">
          <Sparkles className="h-4 w-4 text-bronze" aria-hidden />
          <span className="font-medium">{credits.bonus > 0 ? t('assistant.creditsBonus', { n: left, b: credits.bonus }) : t('assistant.credits', { n: left })}</span>
          {when && <span className="text-ink-soft">{t('assistant.resets', { a: credits.allowance, date: when })}</span>}
        </div>
      )}

      {out && credits && (
        <Card className="border-bronze/40">
          <h2 className="font-serif text-lg font-semibold">{t('assistant.out.title')}</h2>
          <p className="mt-1 text-sm text-ink-soft">{t('assistant.out.body', { a: credits.allowance, date: when })}</p>
          <a href={requestCreditsMailto(email, credits)} className={`${btn.bronze} mt-3`}>
            <Mail className="h-4 w-4" aria-hidden /> {t('assistant.out.request')}
          </a>
        </Card>
      )}

      <form onSubmit={(e) => void ask(e)} className="space-y-2">
        <label htmlFor="ai-question" className="text-sm font-medium">
          {t('assistant.label')}
        </label>
        <textarea
          id="ai-question"
          dir="auto"
          rows={3}
          maxLength={1500}
          className={inputCls}
          placeholder={t('assistant.placeholder')}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={out}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-ink-soft">{t('assistant.costNote')}</p>
          <button type="submit" className={btn.primary} disabled={busy || out || question.trim().length < 3}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} {t('assistant.ask')}
          </button>
        </div>
        <p className="text-xs text-ink-soft">{t('assistant.privacyNote')}</p>
      </form>

      {busy && (
        <p className="flex items-center gap-2 text-sm text-ink-soft" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t('assistant.asking')}
        </p>
      )}
      {note && (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          {t(`assistant.${note}`)}
        </p>
      )}

      {chats.length > 0 && (
        <section aria-labelledby="ai-history" className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 id="ai-history" className="text-sm font-semibold text-ink-soft">
              {t('assistant.history')}
            </h2>
            <button type="button" className="inline-flex items-center gap-1 text-xs text-ink-soft hover:text-danger" onClick={clear}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden /> {t('assistant.clear')}
            </button>
          </div>
          {chats.map((c) => (
            <ChatCard key={c.id} chat={c} />
          ))}
        </section>
      )}
    </div>
  );
}
