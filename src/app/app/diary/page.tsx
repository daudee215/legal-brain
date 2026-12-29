'use client';

import { ChevronLeft, ChevronRight, Gavel, NotebookPen, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { DiaryEditModal } from '../../../components/diary/DiaryEdit';
import { useRole } from '../../../components/shell/RoleProvider';
import { iconBtnCls } from '../../../components/ui/Modal';
import { LockBadge, ShareSwitch } from '../../../components/ui/Privacy';
import { useLang } from '../../../lib/i18n';
import { caseLabel } from '../../../lib/caseLabel';
import { addDiary } from '../../../lib/mutations';
import { btn, Card, CardTitle, EmptyState, inputCls, PageHeader } from '../../../components/ui';
import { errorText } from '../../../components/ui/errorText';
import { Loading } from '../../../components/ui/Loading';
import { useToast } from '../../../components/ui/Toast';
import { formatDate, formatClock, pktDateKey, weekday } from '../../../lib/dates';
import { can } from '../../../lib/permissions';
import { privateCaseIds } from '../../../lib/privateSplit';
import type { DiaryEntry } from '../../../types';
import { hearingLoad, hearingsOn, snapshot, type HearingRow, type Snapshot } from '../../../lib/repo';
import { useData } from '../../../lib/useData';
import { useToday } from '../../../lib/useToday';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function monthGrid(year: number, month: number): (string | null)[] {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay(); // 0 = Sun
  const offset = (first + 6) % 7; // Monday-first
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array(offset).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}

/** [year, month from 0] of a day key. */
const monthOf = (key: string): [number, number] => [Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1];

/** When a case was, or is, before the court on `day`; a hearing saved without a time gives the bare day. */
function timeOn(c: HearingRow['case'], day: string): string {
  if (c.nextHearing && pktDateKey(c.nextHearing) === day) return c.nextHearing;
  return c.hearings.find((h) => pktDateKey(h.date) === day)?.date ?? day;
}

function DiaryPageBody({ db }: { db: Snapshot }) {
  const { role, member } = useRole();
  const toast = useToast();
  const today = useToday();
  const [openedOn, setOpenedOn] = useState(today);
  const [sel, setSel] = useState(today);
  const [[y, m], setYm] = useState(() => monthOf(today));
  // A diary left open overnight moves on to the new day, unless another day was picked.
  if (openedOn !== today) {
    setOpenedOn(today);
    if (sel === openedOn) {
      setSel(today);
      setYm(monthOf(today));
    }
  }
  const { t, dir } = useLang();
  // Notes come straight from the practice data, so a saved, edited or deleted note shows at once.
  const entries = db.diary;
  const [editing, setEditing] = useState<DiaryEntry | null>(null);
  const canWrite = can(role, 'diary.write');
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  const [caseId, setCaseId] = useState('');
  const [shared, setShared] = useState(true);

  const cells = monthGrid(y, m);
  const first = cells.find((k) => k)!;
  // The same rule as Today and the Cause List: the next date, and every hearing already written up.
  const load = useData(() => hearingLoad(first, 31), [first]);
  const hearingDays = new Set(load?.filter((d) => d.count > 0).map((d) => d.date));
  const listed = useData(async () => ({ day: sel, rows: await hearingsOn(sel) }), [sel]);
  const dayHearings =
    listed?.day === sel ? listed.rows.map(({ case: c }) => ({ c, time: timeOn(c, sel) })).sort((a, b) => Date.parse(a.time) - Date.parse(b.time)) : null;
  const noteDays = useMemo(() => new Set(entries.map((e) => pktDateKey(e.date))), [entries]);
  const dayNotes = entries.filter((e) => pktDateKey(e.date) === sel).sort((a, b) => (a.date < b.date ? 1 : -1));
  const lockedByCase = !!caseId && privateCaseIds(db).has(caseId);
  const shift = (n: number) => {
    const d = new Date(Date.UTC(y, m + n, 1));
    setYm([d.getUTCFullYear(), d.getUTCMonth()]);
  };

  return (
    <>
      <PageHeader title={t('diary.title')} subtitle={t('diary.subtitle')} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,420px)_1fr]">
        <Card className="self-start">
          <div className="mb-3 flex items-center justify-between">
            <button onClick={() => shift(-1)} className="rounded p-1.5 hover:bg-line" aria-label={t('diary.prev')}>
              <ChevronLeft className="h-5 w-5 rtl:rotate-180" />
            </button>
            <p className="font-serif text-lg font-semibold">
              {t(`month.${m}`, undefined, MONTHS[m])} {y}
            </p>
            <button onClick={() => shift(1)} className="rounded p-1.5 hover:bg-line" aria-label={t('diary.next')}>
              <ChevronRight className="h-5 w-5 rtl:rotate-180" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-ink-soft">
            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d, i) => (
              <span key={d} className="py-1">
                {t(`dayShort.${i}`, undefined, d)}
              </span>
            ))}
            {cells.map((k, i) =>
              k ? (
                <button
                  key={k}
                  onClick={() => setSel(k)}
                  aria-pressed={sel === k}
                  aria-label={[formatDate(k), hearingDays.has(k) && t('diary.legendHearing'), noteDays.has(k) && t('diary.legendNote')].filter(Boolean).join(dir === 'rtl' ? '، ' : ', ')}
                  className={`relative aspect-square rounded-lg text-sm ${
                    sel === k ? 'bg-night text-ivory' : k === today ? 'border border-bronze text-ink' : 'text-ink hover:bg-line/60'
                  }`}
                >
                  {Number(k.slice(8))}
                  <span className="absolute bottom-1 left-1/2 flex -translate-x-1/2 items-center gap-0.5">
                    {hearingDays.has(k) && <span className="h-1 w-1 rounded-full bg-bronze" />}
                    {noteDays.has(k) && <span className={`h-0.5 w-2 rounded-full ${sel === k ? 'bg-ivory' : 'bg-ok'}`} />}
                  </span>
                </button>
              ) : (
                <span key={`e${i}`} />
              ),
            )}
          </div>
          <p className="mt-3 flex gap-4 text-xs text-ink-soft">
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-bronze" /> {t('diary.legendHearing')}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-0.5 w-2.5 rounded-full bg-ok" /> {t('diary.legendNote')}
            </span>
          </p>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardTitle>
              {t(`today.day.${new Date(`${sel}T00:00:00Z`).getUTCDay()}`, undefined, weekday(sel))}, {formatDate(sel)}
            </CardTitle>
            <h3 className="mb-2 font-sans text-xs font-semibold uppercase tracking-wide text-ink-soft">{t('diary.hearings')}</h3>
            {!dayHearings ? null : dayHearings.length === 0 ? (
              <p className="mb-4 text-sm text-ink-soft">{t('diary.noHearings')}</p>
            ) : (
              <ul className="mb-4 space-y-2">
                {dayHearings.map(({ c, time }) => (
                  <li key={c.id} className="flex items-center gap-2 text-sm">
                    <Gavel className="h-4 w-4 text-bronze" />
                    <span className="w-16 text-ink-soft">{time.includes('T') ? formatClock(time) : ''}</span>
                    <Link href={`/app/case/?id=${c.id}`} className="min-w-0 truncate hover:text-bronze">
                      {c.title}
                    </Link>
                    <LockBadge item={c} />
                  </li>
                ))}
              </ul>
            )}
            <h3 className="mb-2 font-sans text-xs font-semibold uppercase tracking-wide text-ink-soft">{t('diary.notes')}</h3>
            {dayNotes.length === 0 ? (
              <EmptyState title={t('diary.noNotes')} />
            ) : (
              <ul className="space-y-3">
                {dayNotes.map((n) => {
                  const c = db.cases.find((x) => x.id === n.caseId);
                  const author = db.chamber.members.find((x) => x.id === n.authorId);
                  return (
                    <li key={n.id} className="rounded-xl border border-line bg-cream/50 p-3 text-sm">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0">{n.text}</p>
                        {canWrite && (
                          <button
                            type="button"
                            className={`${iconBtnCls} shrink-0`}
                            aria-label={t('edit.diary.editAria', { date: formatDate(n.date) }, `Edit note of ${formatDate(n.date)}`)}
                            title={t('edit.edit', undefined, 'Edit')}
                            onClick={() => setEditing(n)}
                          >
                            <Pencil className="h-4 w-4" aria-hidden />
                          </button>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-ink-soft">
                        <LockBadge item={n} db={db} />{' '}
                        {author?.name} · {formatClock(n.date)}
                        {c && (
                          <>
                            {' · '}
                            <Link href={`/app/case/?id=${c.id}`} className="text-bronze hover:underline">
                              {c.title}
                            </Link>
                          </>
                        )}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {can(role, 'diary.write') && (
            <Card>
              <CardTitle>
                <span className="inline-flex items-center gap-2">
                  <NotebookPen className="h-5 w-5 text-bronze" /> {t('diary.addFor', { date: formatDate(sel) })}
                </span>
              </CardTitle>
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!text.trim()) return;
                  try {
                    // The time now in Pakistan, on the day picked in the calendar.
                    const hhmm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).replace(/^24/, '00');
                    addDiary({ text, authorId: member.id, caseId: caseId || undefined, date: `${sel}T${hhmm}:00+05:00`, private: !lockedByCase && !shared });
                    setText('');
                    setShared(true);
                    setErr('');
                    toast.show(t('edit.diary.added', undefined, 'Note saved'));
                  } catch (x) {
                    setErr(errorText(x, t));
                  }
                }}
              >
                <textarea rows={3} className={inputCls} placeholder={t('diary.placeholder')} value={text} onChange={(e) => setText(e.target.value)} aria-label={t('diary.note')} />
                <div className="flex flex-wrap gap-2">
                  <select className={`${inputCls} sm:w-auto sm:flex-1`} value={caseId} onChange={(e) => setCaseId(e.target.value)} aria-label={t('diary.link')}>
                    <option value="">{t('diary.notLinked')}</option>
                    {db.cases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {caseLabel(c, db.courts)}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className={btn.primary} disabled={!text.trim()}>
                    {t('diary.save')}
                  </button>
                </div>
                <ShareSwitch shared={shared} onChange={setShared} lockedByCase={lockedByCase} />
                {err && <p className="text-sm text-danger">{err}</p>}
              </form>
            </Card>
          )}
        </div>
      </div>
      {editing && (
        <DiaryEditModal
          entry={editing}
          cases={db.cases}
          courts={db.courts}
          onClose={() => setEditing(null)}
          onDone={(m) => {
            setEditing(null);
            toast.show(m);
          }}
        />
      )}
      {toast.node}
    </>
  );
}

export default function DiaryPage() {
  const db = useData(() => snapshot());
  if (!db) return <Loading />;
  return <DiaryPageBody db={db} />;
}
