'use client';

import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, ExternalLink, FileSearch, HelpCircle, Loader2, Save, UploadCloud } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AutoCauseListPanel } from '../../../components/causelist/AutoCauseListPanel';
import { FullCauseList } from '../../../components/causelist/FullCauseList';
import { useAutoCauseLists } from '../../../components/causelist/useAutoCauseLists';
import { useRole } from '../../../components/shell/RoleProvider';
import { Badge, btn, Card, CardTitle, EmptyState, inputCls, Notice, PageHeader } from '../../../components/ui';
import { Loading } from '../../../components/ui/Loading';
import { useToast } from '../../../components/ui/Toast';
import { ACTIVE } from '../../../lib/autoCauseList';
import { courtOfList, listDays, matchCauseList, replacedDate, saveCauseListHits, type CauseListHit } from '../../../lib/causeList';
import { addDays, formatDate, formatClock, formatDayDate, isRealDate, LAST_DAY, todayKey, weekday } from '../../../lib/dates';
import { extractPdfText, isPdf } from '../../../lib/docText';
import { can } from '../../../lib/permissions';
import { hearingsOn, listCases, listCourts, type HearingRow } from '../../../lib/repo';
import { useLang } from '../../../lib/i18n';
import { useData } from '../../../lib/useData';
import { useToday } from '../../../lib/useToday';
import type { Case, Court } from '../../../types';
import { courtGroup, PUNJAB_DISTRICT_CMS } from '../../../data/courts';

/** Choice in the court box for a list whose court she does not know. */
const ANY = 'any';
/** A date on a list from longer ago than this is not the list's day (see listDays). */
const oldest = () => addDays(todayKey(), -60);

function CauseListUpload({ day, today, onDay, cases, courts }: { day: string; today: string; onDay: (day: string) => void; cases: Case[]; courts: Court[] }) {
  const toast = useToast();
  const { t: tr } = useLang();
  const { role } = useRole();
  // Only those who may edit cases can save a court room and serial number; the server refuses them from anyone else.
  const canPlace = can(role, 'cases.edit');
  const canSave = canPlace || can(role, 'diary.write');
  const [busy, setBusy] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [paste, setPaste] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [source, setSource] = useState<string | null>(null);
  const [text, setText] = useState<string | string[] | null>(null);
  /** The court she chose; undefined = the one named at the top of the list, if that is one of hers. */
  const [chosenCourt, setChosenCourt] = useState<string | undefined>(undefined);
  /** The day she said the list is for, when it does not say so itself. */
  const [okDay, setOkDay] = useState<string | null>(null);
  /** Ticks she changed, by day and case: another day starts from the safe defaults again. */
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const openCases = useMemo(() => cases.filter(ACTIVE), [cases]);
  const myCourts = useMemo(() => courts.filter((c) => openCases.some((x) => x.courtId === c.id)), [courts, openCases]);
  const court = useMemo(() => {
    if (chosenCourt || text === null) return chosenCourt ?? ANY;
    // Looked up among all courts, so the list of a bench she has no cases in is not taken for the main seat's.
    const named = courtOfList(text, courts);
    return myCourts.some((c) => c.id === named) ? named! : ANY;
  }, [chosenCourt, text, courts, myCourts]);
  const days = useMemo(() => (text === null ? [] : listDays(text, oldest())), [text]);
  const hits = useMemo(
    () => (text === null ? null : matchCauseList(text, court === ANY ? openCases : openCases.filter((c) => c.courtId === court), { from: court === ANY ? 'unknown' : 'upload', day, since: oldest() })),
    [text, court, openCases, day],
  );
  // A wrong date is worse than a missing one: nothing is saved until the day of the list is certain.
  const dayKnown = days.includes(day) || okDay === day;
  // Punjab district lists can't be fetched (the public form has a check question): show how to bring one in.
  const punjab = cases.filter((c) => {
    const court = courts.find((x) => x.id === c.courtId);
    return court && courtGroup(court) === 'punjab';
  }).length;

  function run(list: string | string[], from: string) {
    setText(list);
    setSource(from);
    setChosenCourt(undefined);
    setOkDay(null);
    setTicks({});
  }

  const caseOf = (id: string) => cases.find((c) => c.id === id);
  /** Printed under the heading of another day in the same list. */
  const otherDay = (h: CauseListHit) => (days.includes(day) && h.day && h.day !== day ? h.day : undefined);
  const replaces = (h: CauseListHit) => {
    const c = caseOf(h.caseId);
    return c && replacedDate(c, day);
  };
  const isOn = (h: CauseListHit) => !otherDay(h) && (ticks[`${day}|${h.caseId}`] ?? (h.kind === 'matched' && dayKnown && !replaces(h)));
  const chosen = hits?.filter(isOn) ?? [];

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!isPdf(file)) {
      setError(tr('cl.notPdf'));
      return;
    }
    setBusy(tr('cl.reading', { name: file.name }));
    try {
      const pages = await extractPdfText(file);
      if (!pages.join('').trim()) {
        setError(tr('cl.scan'));
        setText(null);
      } else run(pages, pages.length === 1 ? tr('cl.pages1', { name: file.name }) : tr('cl.pagesN', { name: file.name, n: pages.length }));
    } catch {
      setError(tr('cl.damaged'));
    } finally {
      setBusy(null);
    }
  }

  function save() {
    if (!dayKnown || !canSave) return;
    const n = saveCauseListHits(day, chosen, canPlace ? undefined : 'date');
    if (!canPlace) toast.show(n ? tr('cl.savedDates', { date: formatDate(day), n }) : tr('cl.datesSame'));
    else toast.show(n === 1 ? tr('cl.saved1', { date: formatDate(day) }) : tr('cl.savedN', { n, date: formatDate(day) }));
  }

  const matched = hits?.filter((h) => h.kind === 'matched') ?? [];
  const possible = hits?.filter((h) => h.kind === 'possible') ?? [];
  const isToday = day === today;

  const hitCard = (h: CauseListHit, i: number) => {
    const c = caseOf(h.caseId);
    if (!c) return null;
    const inCourt = courts.find((x) => x.id === c.courtId);
    const on = isOn(h);
    const under = otherDay(h);
    const from = replaces(h);
    return (
      <motion.li
        key={h.caseId}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: i * 0.04 }}
        className={`rounded-2xl border p-4 transition ${on ? 'border-bronze/50 bg-bronze/[0.06]' : 'border-line bg-paper'}`}
      >
        <div className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-1.5 h-4 w-4 accent-bronze"
            checked={on}
            disabled={!!under}
            aria-label={tr('cl.include', { title: c.title })}
            onChange={(e) => {
              const { checked } = e.target;
              setTicks((prev) => ({ ...prev, [`${day}|${h.caseId}`]: checked }));
            }}
          />
          <div className="flex shrink-0 gap-2 text-center">
            <div className="w-14 rounded-xl bg-cream px-2 py-1.5">
              <p className="text-[10px] uppercase tracking-wide text-ink-soft">{tr('cl.sr')}</p>
              <p className="font-serif text-xl font-bold">{h.srNo ?? '—'}</p>
            </div>
            <div className="w-14 rounded-xl bg-cream px-2 py-1.5">
              <p className="text-[10px] uppercase tracking-wide text-ink-soft">{tr('cl.court')}</p>
              <p className="font-serif text-xl font-bold">{h.courtRoom ?? '—'}</p>
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <Link href={`/app/case/?id=${c.id}`} className="font-medium hover:text-bronze">
              <bdi>{c.title}</bdi>
            </Link>
            <p className="text-xs text-ink-soft">
              <bdi>{c.caseNo}</bdi> · <bdi>{inCourt?.shortName ?? ''}</bdi> · {tr('cl.page', { n: h.page })}
              {h.bench ? (
                <>
                  {' '}
                  · <bdi>{h.bench}</bdi>
                </>
              ) : null}
            </p>
            {h.kind === 'possible' && <p className="mt-1 text-sm text-bronze">{tr(h.sameNo ? 'cl.whyNumber' : 'cl.whyName')}</p>}
            {under ? (
              <p className="mt-1 text-sm text-danger">{tr('cl.lineDay', { date: formatDayDate(under) })}</p>
            ) : from ? (
              <p className="mt-1 text-sm text-danger">{tr('cl.willChange', { from: formatDayDate(from), to: formatDayDate(day) })}</p>
            ) : null}
            <p dir="ltr" className="mt-2 truncate rounded-lg bg-cream/70 px-2 py-1 font-mono text-[11px] text-ink-soft" title={h.line}>
              {h.line}
            </p>
          </div>
        </div>
      </motion.li>
    );
  };

  const pickDay = (d: string) => {
    setOkDay(d);
    onDay(d);
  };
  const dayButton = (d: string) => (
    <button key={d} type="button" className={btn.ghost} onClick={() => pickDay(d)}>
      {tr('cl.useDay', { date: formatDayDate(d) })}
    </button>
  );
  const listed = days.map(formatDayDate).join(' · ');

  /** Which day the list is for: read from its heading, or asked. */
  const dayCheck = dayKnown ? (
    days.length > 1 && (
      <div className="space-y-2 text-sm text-ink-soft">
        <p>{tr('cl.otherDays', { list: days.filter((d) => d !== day).map(formatDayDate).join(' · ') })}</p>
        <div className="flex flex-wrap gap-2">{days.filter((d) => d !== day).slice(0, 7).map(dayButton)}</div>
      </div>
    )
  ) : (
    <div role="alert" className="space-y-3 rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-sm">
      <p className="flex items-start gap-2 text-danger">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span>{days.length ? tr('cl.wrongDay', { list: listed, day: formatDayDate(day) }) : tr('cl.noDay')}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {days.length ? (
          <>
            {days.slice(0, 7).map(dayButton)}
            <button type="button" className={btn.ghost} onClick={() => setOkDay(day)}>
              {tr('cl.keepDay', { date: formatDayDate(day) })}
            </button>
          </>
        ) : (
          <>
            {[...new Set([today, addDays(today, 1), day])].map(dayButton)}
            <input type="date" max={LAST_DAY} className={`${inputCls} w-auto`} aria-label={tr('cl.listDay')} onChange={(e) => isRealDate(e.target.value) && pickDay(e.target.value)} />
          </>
        )}
      </div>
    </div>
  );

  return (
    <Card className="mb-6">
      <CardTitle action={<Badge tone="bronze">Beta</Badge>}>{tr('cl.findTitle')}</CardTitle>
      {punjab > 0 && (
        <div className="mb-4 rounded-xl border border-line bg-cream/50 px-4 py-3 text-sm">
          <p className="font-medium">{tr('cl.pb.title', { n: punjab })}</p>
          <ol className="mt-1 list-decimal space-y-0.5 ps-5 text-ink-soft">
            <li>{tr('cl.pb.s0')}</li>
            <li>{tr('cl.pb.s1')}</li>
            <li>{tr('cl.pb.s2')}</li>
            <li>{tr('cl.pb.s3')}</li>
            <li>{tr('cl.pb.s4')}</li>
          </ol>
          <div className="mt-3 flex flex-wrap gap-2">
            <a className={btn.ghost} href={PUNJAB_DISTRICT_CMS} target="_blank" rel="noopener noreferrer">
              {tr('cl.pb.open')} <ExternalLink className="h-4 w-4" />
            </a>
            <button type="button" className={btn.ghost} onClick={() => setShowPaste(true)}>
              {tr('cl.pb.paste')}
            </button>
          </div>
        </div>
      )}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void onFile(e.dataTransfer.files[0]);
        }}
        className={`rounded-2xl border-2 border-dashed p-6 text-center transition ${over ? 'border-bronze bg-bronze/5' : 'border-line bg-cream/40'}`}
      >
        {busy ? (
          <p className="inline-flex items-center gap-2 text-sm text-ink-soft">
            <Loader2 className="h-4 w-4 animate-spin text-bronze" /> {busy}
          </p>
        ) : (
          <>
            <UploadCloud className="mx-auto h-8 w-8 text-bronze" />
            <p className="mt-2 text-sm font-medium">{tr('cl.drop')}</p>
            <label className="mt-1 inline-block cursor-pointer text-sm text-bronze hover:underline">
              {tr('cl.choose')}
              <input type="file" accept="application/pdf,.pdf" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
            </label>
            <p className="mt-1 text-xs text-ink-soft">{tr('cl.local')}</p>
          </>
        )}
      </div>
      <button type="button" className="mt-3 text-sm text-ink-soft hover:text-bronze" onClick={() => setShowPaste(!showPaste)} aria-expanded={showPaste}>
        {showPaste ? tr('cl.hidePaste') : tr('cl.showPaste')}
      </button>
      {showPaste && (
        <div className="mt-2 space-y-2">
          <textarea
            rows={6}
            className={inputCls}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder={'Court No. 21\n15. WP No.30112 of 2026 Zahid Traders v. Federation …'}
            aria-label={tr('cl.textAria')}
          />
          <button type="button" className={btn.primary} disabled={!paste.trim()} onClick={() => run(paste, tr('cl.pasted'))}>
            <FileSearch className="h-4 w-4" /> {tr('cl.find')}
          </button>
        </div>
      )}
      {error && <p className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      {hits && (
        <div className="mt-5 space-y-5">
          <label className="block text-sm">
            <span className="mb-1 block text-ink-soft">{tr('cl.whichCourt')}</span>
            <select className={`${inputCls} w-auto max-w-full`} value={court} onChange={(e) => setChosenCourt(e.target.value)}>
              <option value={ANY}>{tr('cl.anyCourt')}</option>
              {myCourts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {hits.length > 0 && dayCheck}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-soft">
              <span className="font-medium text-ink">{source}</span> — {tr('cl.counts', { found: matched.length, possible: possible.length })}
            </p>
            {canSave ? (
              <button type="button" className={btn.bronze} disabled={!dayKnown || chosen.length === 0} onClick={save}>
                <Save className="h-4 w-4" /> {!canPlace ? tr('cl.saveDates') : isToday ? tr('cl.saveToday') : tr('cl.saveDay', { date: formatDate(day) })} ({chosen.length})
              </button>
            ) : (
              <p className="text-sm text-ink-soft">{tr('cl.askSenior')}</p>
            )}
          </div>
          {canSave && !canPlace && <p className="text-sm text-ink-soft">{tr('cl.clerkNote')}</p>}
          {hits.length === 0 && <EmptyState title={tr('cl.noneTitle')} body={tr('cl.noneBody')} />}
          {matched.length > 0 && (
            <section>
              <h3 className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-ok">
                <CheckCircle2 className="h-4 w-4" /> {tr('cl.matched')}
              </h3>
              <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">{matched.map(hitCard)}</ul>
            </section>
          )}
          {possible.length > 0 && (
            <section>
              <h3 className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-bronze">
                <HelpCircle className="h-4 w-4" /> {tr('cl.possible')}
              </h3>
              <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">{possible.map(hitCard)}</ul>
            </section>
          )}
        </div>
      )}
      {toast.node}
    </Card>
  );
}

export default function CauseListPage() {
  const [day, setDay] = useState<string | null>(null);
  const today = useToday();
  const lastToday = useRef(today);
  // Left open overnight, the page moves to the new day, unless another day was chosen.
  useEffect(() => {
    const was = lastToday.current;
    lastToday.current = today;
    setDay((d) => (d === null || d === was ? today : d));
  }, [today]);
  const rows = useData(async () => (day ? hearingsOn(day) : []), [day]);
  const lib = useData(async () => ({ cases: await listCases({}), courts: await listCourts() }));
  const auto = useAutoCauseLists();
  const { t: tr } = useLang();

  if (!day || !rows || !lib) return <Loading />;
  const groups = new Map<string, HearingRow[]>();
  for (const r of rows) groups.set(r.court.id, [...(groups.get(r.court.id) ?? []), r]);

  const tab = (key: string, label: string) => (
    <button
      key={label}
      onClick={() => setDay(key)}
      aria-pressed={day === key}
      className={`rounded-lg px-4 py-1.5 text-sm ${day === key ? 'bg-night text-ivory' : 'hover:bg-line/50'}`}
    >
      {label}
    </button>
  );

  return (
    <>
      <PageHeader
        title={tr('cl.title')}
        subtitle={tr('cl.subtitle', { day: tr(`today.day.${new Date(`${day}T00:00:00Z`).getUTCDay()}`, undefined, weekday(day)), date: formatDate(day), n: rows.length })}
      />
      <Notice>
        {tr('cause.autoCourts')} {tr('cause.autoOther')}{' '}
        <a href="#full-list" className="font-medium text-bronze underline-offset-2 hover:underline">
          {tr('cause.browseFull')}
        </a>
      </Notice>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-xl border border-line bg-paper p-1">
          {tab(today, tr('cl.today'))}
          {tab(addDays(today, 1), tr('cl.tomorrow'))}
        </div>
        <input type="date" className={`${inputCls} w-auto`} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label={tr('cl.pickDate')} />
      </div>

      <AutoCauseListPanel day={day} auto={auto} />

      <CauseListUpload day={day} today={today} onDay={setDay} cases={lib.cases} courts={lib.courts} />

      {rows.length === 0 ? (
        <EmptyState title={tr('cl.emptyTitle')} body={tr('cl.emptyBody')} />
      ) : (
        <div className="space-y-6">
          {[...groups.values()].map((list) => {
            const court = list[0].court;
            return (
              <Card key={court.id}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold">{court.name}</h2>
                    <p className="text-xs text-ink-soft">{court.city}</p>
                  </div>
                  <a href={court.statusUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-bronze hover:underline">
                    {tr('cl.official')} <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
                <ul className="divide-y divide-line">
                  {list.map(({ case: c, entry }) => (
                    <li key={c.id} className="grid gap-2 py-3 sm:grid-cols-[150px_70px_1fr] sm:items-center">
                      <div className="text-sm">
                        <p className="font-medium">{entry?.bench || tr('cl.noBench')}</p>
                        <p className="text-xs text-ink-soft">
                          {entry?.courtRoom ? tr('cl.room', { n: entry.courtRoom }) : '—'} · {c.nextHearing ? formatClock(c.nextHearing) : ''}
                        </p>
                      </div>
                      <p className="text-sm">
                        <span className="text-xs text-ink-soft">{tr('cl.sr')} </span>
                        <span className="font-serif text-xl font-bold">{entry?.srNo || '—'}</span>
                      </p>
                      <div className="min-w-0">
                        <Link href={`/app/case/?id=${c.id}`} className="font-medium hover:text-bronze">
                          {c.title}
                        </Link>
                        <p className="text-xs text-ink-soft">
                          {c.caseNo} · {c.stage}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      <FullCauseList day={day} cases={lib.cases} courts={lib.courts} />
    </>
  );
}
