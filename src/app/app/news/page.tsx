'use client';

import { Bell, Gavel, Landmark, Newspaper, Settings } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Badge, btn, Card, EmptyState, PageHeader } from '../../../components/ui';
import { Loading } from '../../../components/ui/Loading';
import { formatDate, formatClock } from '../../../lib/dates';
import { useLang } from '../../../lib/i18n';
import type { AppNotification } from '../../../types';
import { snapshot, type Snapshot } from '../../../lib/repo';
import { useData } from '../../../lib/useData';

const ICON = { hearing: Gavel, judgment: Landmark, news: Newspaper, system: Settings } as const;

function NewsInnerBody({ db }: { db: Snapshot }) {
  const params = useSearchParams();
  const { t: tr, lang } = useLang();
  const [tab, setTab] = useState<'news' | 'notifications'>('news');
  const [notes, setNotes] = useState<AppNotification[]>(() => [...db.notifications].sort((a, b) => (a.date < b.date ? 1 : -1)));
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    setTab(params.get('tab') === 'notifications' ? 'notifications' : 'news');
  }, [params]);

  if (!mounted) return <Loading />;
  const unread = notes.filter((n) => !n.read).length;
  // Nothing in the app makes notifications yet: without any there is no tab for them, as there is no bell (Notifications.tsx).
  const showNews = tab === 'news' || !notes.length;

  return (
    <>
      <PageHeader title={tr('news.title')} subtitle={notes.length ? tr('news.subtitle') : undefined} />
      {notes.length > 0 && (
        <div className="mb-6 flex gap-1 rounded-xl border border-line bg-paper p-1 text-sm sm:w-fit">
          {(['news', 'notifications'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} className={`flex-1 rounded-lg px-4 py-1.5 ${tab === t ? 'bg-night text-ivory' : 'hover:bg-line/50'}`}>
              {t === 'news' ? tr('news.tab.news') : `${tr('news.tab.notifications')}${unread ? ` (${unread})` : ''}`}
            </button>
          ))}
        </div>
      )}

      {showNews ? (
        <Card>
          <EmptyState title={tr('news.soon')} body={tr('news.soonBody')} />
        </Card>
      ) : (
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm text-ink-soft">{unread ? tr('news.unread', { n: unread }) : tr('news.allRead')}</p>
            <button className={btn.ghost} disabled={!unread} onClick={() => setNotes(notes.map((n) => ({ ...n, read: true })))}>
              {tr('news.markAll')}
            </button>
          </div>
          <ul className="divide-y divide-line">
            {notes.map((n) => {
              const Icon = ICON[n.kind] ?? Bell;
              const body = (
                <div className="flex items-start gap-3 py-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-cream">
                    <Icon className="h-4 w-4 text-bronze" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`text-sm ${n.read ? '' : 'font-semibold'}`}>{n.title}</p>
                    <p className="text-xs text-ink-soft">
                      {formatDate(n.date)}
                      {lang === 'ur' ? '، ' : ', '}
                      {formatClock(n.date)} · {tr(`news.kind.${n.kind}`, undefined, n.kind)}
                    </p>
                  </div>
                  {!n.read && <Badge tone="danger">{tr('news.new')}</Badge>}
                </div>
              );
              return (
                <li key={n.id}>
                  {n.href ? (
                    <Link href={n.href} className="block hover:bg-cream/40" onClick={() => setNotes(notes.map((x) => (x.id === n.id ? { ...x, read: true } : x)))}>
                      {body}
                    </Link>
                  ) : (
                    body
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <p className="mt-4 text-xs text-ink-soft">
        {tr('news.phone')}{' '}
        <Link href="/app/account/#reminders" className="font-medium text-bronze hover:underline">
          {tr('news.phoneGo')}
        </Link>
      </p>
    </>
  );
}

export default function NewsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <NewsInner />
    </Suspense>
  );
}

function NewsInner() {
  const db = useData(() => snapshot());
  if (!db) return <Loading />;
  return <NewsInnerBody db={db} />;
}
