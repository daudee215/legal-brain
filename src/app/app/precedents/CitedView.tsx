'use client';

import { BookmarkPlus, Check, ChevronDown, ChevronUp, ExternalLink, Search } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Badge, btn, Card, EmptyState, inputCls, Notice } from '../../../components/ui';
import { Loading } from '../../../components/ui/Loading';
import { useToast } from '../../../components/ui/Toast';
import { libraryCourt, loadOfficialJudgments, officialHref, type OfficialJudgment } from '../../../lib/caselaw';
import { normaliseCitation } from '../../../lib/citations';
import { formatDate } from '../../../lib/dates';
import { useLang } from '../../../lib/i18n';
import { addPrecedent } from '../../../lib/mutations';
import { courtOfCitation, journalsOf, loadCitedPrecedents, searchCited, type CitedIndex, type CitedPrecedent, type TreatmentCounts } from '../../../lib/precedents';
import type { Precedent } from '../../../types';

const PAGE = 25;
const TREATMENTS: (keyof TreatmentCounts)[] = ['followed', 'relied', 'distinguished', 'overruled', 'referred'];
const fmt = (n: number) => n.toLocaleString('en-US');
const bankKey = (c: string) => normaliseCitation(c) ?? c.trim().toLowerCase();

function initialQuery() {
  try {
    return new URLSearchParams(window.location.search).get('q') || '';
  } catch {
    return '';
  }
}

function CitingList({ p, judgments }: { p: CitedPrecedent; judgments: Map<string, OfficialJudgment> | null }) {
  const { t } = useLang();
  return (
    <div className="mt-3 border-t border-line pt-3">
      {!judgments ? (
        <Loading />
      ) : (
        <ul className="space-y-1.5 text-sm">
          {p.citedBy.map((id) => {
            const j = judgments.get(id);
            return (
              <li key={id}>
                <Link href={officialHref(id)} className="hover:text-bronze">
                  {j?.title ?? id}
                </Link>
                {j && (
                  <span className="ml-1 text-xs text-ink-soft">
                    · {libraryCourt(j.courtId)?.short ?? j.courtId.toUpperCase()}
                    {j.date ? ` · ${j.dateKnown ? formatDate(j.date) : j.date.slice(0, 4)}` : ''}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {p.count > p.citedBy.length && <p className="mt-2 text-xs text-ink-soft">{t('prec.citingCapped', { shown: fmt(p.citedBy.length), n: fmt(p.count) })}</p>}
    </div>
  );
}

function CitedRow({
  p,
  saved,
  open,
  onToggle,
  onSave,
  judgments,
}: {
  p: CitedPrecedent;
  saved: boolean;
  open: boolean;
  onToggle: () => void;
  onSave: () => void;
  judgments: Map<string, OfficialJudgment> | null;
}) {
  const { t } = useLang();
  const court = courtOfCitation(p);
  const treat = TREATMENTS.filter((k) => p.treatment[k] > 0);
  return (
    <Card>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-sm font-semibold">{p.citation}</p>
          {p.title ? (
            <h3 className="mt-0.5 font-serif text-lg font-semibold leading-snug">{p.title}</h3>
          ) : (
            <p className="mt-0.5 text-sm italic text-ink-soft">{t('prec.noName')}</p>
          )}
          <p className="text-xs text-ink-soft">{[p.journal, court, p.year || ''].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="shrink-0">
          <Badge tone="bronze">{p.count === 1 ? t('prec.citedByOne') : t('prec.citedBy', { n: fmt(p.count) })}</Badge>
        </div>
      </div>
      {treat.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-1.5" aria-label={t('prec.treatmentAria')}>
          {treat.map((k) => (
            <span key={k} className="rounded-full bg-line/50 px-2 py-0.5 text-[11px] font-medium text-ink">
              {t(`prec.${k}`, { n: fmt(p.treatment[k]) })}
            </span>
          ))}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className={`${btn.ghost} px-3 py-1.5 text-xs`} aria-expanded={open} onClick={onToggle}>
          {open ? <ChevronUp className="h-3.5 w-3.5" aria-hidden /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden />}
          {open ? t('prec.hideCiting') : t('prec.showCiting', { n: fmt(p.count) })}
        </button>
        {p.ourId && (
          <Link href={officialHref(p.ourId)} className={`${btn.ghost} px-3 py-1.5 text-xs`} aria-label={t('prec.openAria', { cite: p.citation })}>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden /> {t('prec.open')}
          </Link>
        )}
        {saved ? (
          <span className="inline-flex items-center gap-1 px-2 text-xs font-medium text-ok">
            <Check className="h-3.5 w-3.5" aria-hidden /> {t('prec.saved')}
          </span>
        ) : (
          <button className={`${btn.ghost} px-3 py-1.5 text-xs`} onClick={onSave} aria-label={t('prec.saveAria', { cite: p.citation })}>
            <BookmarkPlus className="h-3.5 w-3.5" aria-hidden /> {t('prec.save')}
          </button>
        )}
      </div>
      {open && <CitingList p={p} judgments={judgments} />}
    </Card>
  );
}

/** Citations found inside the library's judgments, most cited first. */
export function CitedView({ bank }: { bank: Precedent[] }) {
  const { t } = useLang();
  const toast = useToast();
  const [idx, setIdx] = useState<CitedIndex | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const [journal, setJournal] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [judgments, setJudgments] = useState<Map<string, OfficialJudgment> | null>(null);

  useEffect(() => {
    setQ(initialQuery());
    loadCitedPrecedents()
      .then(setIdx)
      .catch(() => setFailed(true));
  }, []);

  // titles of citing judgments, loaded the first time a list is opened
  useEffect(() => {
    if (open.size === 0 || judgments) return;
    loadOfficialJudgments()
      .then((all) => setJudgments(new Map(all.map((j) => [j.id, j]))))
      .catch(() => setJudgments(new Map()));
  }, [open, judgments]);

  useEffect(() => setShown(PAGE), [q, journal]);

  const rows = useMemo(() => (idx ? searchCited(idx.list, q, journal) : []), [idx, q, journal]);
  const journals = useMemo(() => (idx ? journalsOf(idx.list) : []), [idx]);
  const savedKeys = useMemo(() => new Set(bank.map((b) => bankKey(b.citation))), [bank]);

  if (failed) return <EmptyState title={t('prec.loadFailedTitle')} body={t('prec.loadFailedBody')} />;
  if (!idx) return <Loading label={t('prec.loading')} />;

  const save = (p: CitedPrecedent) => {
    addPrecedent({ citation: p.citation, title: p.title ?? '', court: courtOfCitation(p), year: p.year || undefined, tags: [], note: '', caseIds: [] });
    toast.show(t('prec.savedToast', { cite: p.citation }));
  };
  const toggle = (c: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });

  return (
    <>
      <Notice>{t('prec.citedNote', { n: fmt(idx.meta.judgments) })}</Notice>
      <div className="mb-3 grid gap-3 sm:grid-cols-[1fr_190px]">
        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" aria-hidden />
          <input className={`${inputCls} pl-9`} placeholder={t('prec.searchPlaceholder')} aria-label={t('prec.searchAria')} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <select className={inputCls} aria-label={t('prec.journalAria')} value={journal} onChange={(e) => setJournal(e.target.value)}>
          <option value="">{t('prec.allJournals')}</option>
          {journals.map(([j, n]) => (
            <option key={j} value={j}>
              {j} ({fmt(n)})
            </option>
          ))}
        </select>
      </div>
      {rows.length === 0 ? (
        <EmptyState title={t('prec.emptyTitle')} body={t('prec.emptyBody')} />
      ) : (
        <>
          <p className="mb-3 text-xs text-ink-soft" aria-live="polite">
            {rows.length === 1 ? t('prec.countOne') : t('prec.count', { n: fmt(rows.length) })}
          </p>
          <div className="space-y-4">
            {rows.slice(0, shown).map((p) => (
              <CitedRow
                key={p.citation}
                p={p}
                saved={savedKeys.has(bankKey(p.citation))}
                open={open.has(p.citation)}
                onToggle={() => toggle(p.citation)}
                onSave={() => save(p)}
                judgments={judgments}
              />
            ))}
          </div>
          {rows.length > shown && (
            <div className="mt-6 text-center">
              <button className={btn.ghost} onClick={() => setShown((n) => n + PAGE)}>
                {t('prec.showMore', { n: fmt(rows.length - shown) })}
              </button>
            </div>
          )}
        </>
      )}
      {toast.node}
    </>
  );
}
