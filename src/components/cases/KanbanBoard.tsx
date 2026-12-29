'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { CalendarClock, GripVertical } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatDate } from '../../lib/dates';
import { useLang } from '../../lib/i18n';
import { LockBadge } from '../ui/Privacy';
import { CASE_STATUSES, type Case, type CaseStatus, type Client, type Court } from '../../types';

/** Cards drawn in each column at first, and added by each "Show more". */
const CARDS = 50;

/**
 * Cases grouped by status. Senior/junior can drag a card to another column; onMove saves the new status
 * (or returns false to leave the card where it is).
 */
export function KanbanBoard({
  rows,
  courts,
  clients,
  canEdit,
  onMove,
}: {
  rows: Case[];
  courts: Court[];
  clients: Client[];
  canEdit: boolean;
  onMove?: (c: Case, to: CaseStatus) => boolean | void;
}) {
  const { t } = useLang();
  const [most, setMost] = useState(CARDS);
  const [override, setOverride] = useState<Record<string, CaseStatus>>({});
  // Only until the saved rows arrive: a closed case given a new date is open again, and must leave this column.
  useEffect(() => setOverride({}), [rows]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<CaseStatus | null>(null);
  const status = (c: Case) => override[c.id] ?? c.status;
  const label = (s: CaseStatus) => t(s === 'reserved' ? 'cases.reserved' : `status.${s}`);

  return (
    <div className="scrollbar-thin -mx-4 overflow-x-auto px-4 pb-3 lg:mx-0 lg:px-0">
      <div className="grid min-w-[1050px] grid-cols-5 gap-4">
        {CASE_STATUSES.map((s) => {
          const col = rows.filter((c) => status(c) === s);
          return (
            <section
              key={s}
              aria-label={t('cases.column', { status: label(s) })}
              onDragOver={(e) => {
                if (!canEdit || !dragId) return;
                e.preventDefault();
                setOver(s);
              }}
              onDragLeave={() => setOver((o) => (o === s ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                const c = rows.find((r) => r.id === dragId);
                setOver(null);
                setDragId(null);
                if (!c || status(c) === s) return;
                if (onMove?.(c, s) === false) return;
                setOverride((o) => ({ ...o, [c.id]: s }));
              }}
              className={`flex min-h-64 flex-col rounded-2xl border p-3 transition-colors ${
                over === s ? 'border-bronze bg-bronze/10' : 'border-line bg-cream/60'
              }`}
            >
              <header className="mb-3 flex items-center justify-between px-1">
                <h2 className="font-sans text-xs font-semibold uppercase tracking-wider text-ink-soft">{label(s)}</h2>
                <span className="grid h-5 min-w-5 place-items-center rounded-full bg-paper px-1.5 text-[11px] font-semibold tabular-nums">{col.length}</span>
              </header>
              <ul className="flex flex-1 flex-col gap-2.5">
                <AnimatePresence initial={false}>
                  {col.slice(0, most).map((c) => (
                    <motion.li
                      key={c.id}
                      layout
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: dragId === c.id ? 0.45 : 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                    >
                      <div
                        draggable={canEdit}
                        onDragStart={(e) => {
                          setDragId(c.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDragId(null);
                          setOver(null);
                        }}
                        className={`group rounded-xl border border-line bg-paper p-3 shadow-sm transition hover:-translate-y-0.5 hover:border-bronze/40 hover:shadow-lg hover:shadow-bronze/10 ${canEdit ? 'cursor-grab active:cursor-grabbing' : ''}`}
                      >
                        <div className="flex items-start gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="font-mono text-[10.5px] text-ink-soft">{c.caseNo}</p>
                            <Link href={`/app/case/?id=${c.id}`} className="mt-0.5 block text-sm font-medium leading-snug hover:text-bronze">
                              {c.title}
                            </Link>
                          </div>
                          {canEdit && <GripVertical className="mt-1 h-4 w-4 shrink-0 text-ink-soft/50 group-hover:text-ink-soft" aria-hidden />}
                        </div>
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="rounded-full bg-bronze/10 px-2 py-0.5 font-medium text-bronze">{t(`cat.${c.category}`, undefined, c.category)}</span>
                          <span className="rounded-full bg-line/60 px-2 py-0.5 text-ink">{courts.find((x) => x.id === c.courtId)?.shortName}</span>
                          <LockBadge item={c} />
                        </div>
                        <div className="mt-2.5 flex items-center justify-between border-t border-line/70 pt-2 text-[11px] text-ink-soft">
                          <span className="truncate">{clients.find((x) => x.id === c.clientId)?.name}</span>
                          {c.nextHearing && (
                            <span className="inline-flex shrink-0 items-center gap-1">
                              <CalendarClock className="h-3 w-3" /> {formatDate(c.nextHearing).split(' ').slice(0, 2).join(' ')}
                            </span>
                          )}
                        </div>
                      </div>
                    </motion.li>
                  ))}
                </AnimatePresence>
                {col.length > most && (
                  <li>
                    <button type="button" className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs font-medium text-bronze hover:underline" onClick={() => setMost(most + CARDS)}>
                      {t('cases.showMore')}
                    </button>
                  </li>
                )}
                {col.length === 0 && (
                  <li className="grid flex-1 place-items-center rounded-xl border border-dashed border-line px-3 py-8 text-center text-xs text-ink-soft">
                    {t(canEdit ? 'cases.dragHere' : 'cases.noneHere')}
                  </li>
                )}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
