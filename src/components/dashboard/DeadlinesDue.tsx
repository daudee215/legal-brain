'use client';

import { Hourglass } from 'lucide-react';
import Link from 'next/link';
import { formatDate } from '../../lib/dates';
import { computeDeadline, sortByUrgency } from '../../lib/deadlines';
import { useLang } from '../../lib/i18n';
import { REMEDIES } from '../../lib/limitation';
import { getDb } from '../../lib/store';
import { useData } from '../../lib/useData';
import { useToday } from '../../lib/useToday';
import { useRemedyName } from '../deadlines/RemedyOptions';
import { Badge, Card, CardTitle } from '../ui';
import { LockBadge } from '../ui/Privacy';

/** Limitation countdowns not filed yet whose last day has passed or is 7 days away or less, most urgent first. */
export function useDueDeadlines() {
  const today = useToday();
  return useData(async () => {
    const db = getDb();
    const rows = db.deadlines
      .filter((d) => !d.filedOn && REMEDIES.some((r) => r.id === d.remedyId))
      .map((d) => ({ d, info: computeDeadline(d, today), case: db.cases.find((c) => c.id === d.caseId) }));
    return sortByUrgency(rows.filter((r) => r.info.status === 'overdue' || r.info.status === 'urgent'));
  }, [today]);
}

const SHOWN = 5;

/** Dashboard and Today: the last days to file that are close or gone. Nothing when there are none. */
export function DeadlinesDueCard() {
  const { t } = useLang();
  const remedyName = useRemedyName();
  const rows = useDueDeadlines();
  if (!rows?.length) return null;
  return (
    <Card className="border-danger/40">
      <CardTitle action={<Badge tone="danger">{rows.length}</Badge>}>
        <span className="inline-flex items-center gap-2">
          <Hourglass className="h-5 w-5 text-danger" aria-hidden /> {t('dl.dueTitle')}
        </span>
      </CardTitle>
      <ul className="divide-y divide-line">
        {rows.slice(0, SHOWN).map(({ d, info, case: c }) => (
          <li key={d.id}>
            <Link href={c ? `/app/case/?id=${c.id}` : '/app/tasks/?tab=deadlines'} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 hover:text-bronze">
              <span className="min-w-0 flex-1 basis-48">
                <span className="block font-medium">
                  {c?.title ?? t('dl.removed')} {c && <LockBadge item={c} />}
                </span>
                <span className="text-xs text-ink-soft">{remedyName(info.remedy)}</span>
              </span>
              <span className="text-xs font-semibold text-danger">
                {formatDate(info.lastDay)} ·{' '}
                {info.daysLeft === 0
                  ? t('lim.lastToday')
                  : `${Math.abs(info.daysLeft)} ${t(info.daysLeft < 0 ? (info.daysLeft === -1 ? 'lim.dayOver' : 'lim.daysOver') : info.daysLeft === 1 ? 'lim.dayLeft' : 'lim.daysLeft')}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/app/tasks/?tab=deadlines" className="mt-3 inline-block text-sm font-medium text-bronze hover:underline">
        {t('dl.dueAll')}
      </Link>
    </Card>
  );
}
