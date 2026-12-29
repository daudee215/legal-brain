'use client';

import { ArrowLeft, Printer } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { btn, EmptyState, inputCls } from '../../../../components/ui';
import { Loading } from '../../../../components/ui/Loading';
import { formatPk, todayKey } from '../../../../lib/dates';
import { daySheet } from '../../../../lib/daySheet';
import { getChamber, hearingsOn, listMembers } from '../../../../lib/repo';
import { useData } from '../../../../lib/useData';

type Lang = 'en' | 'ur';

const T = {
  en: {
    title: 'Day sheet',
    sr: 'No.',
    case: 'Case',
    stage: 'Stage',
    last: 'Last proceedings',
    counsel: 'Appearing',
    outcome: 'What happened · next date',
    none: 'No hearings on this day.',
    noneBody: 'Pick another date, or add the next dates to your cases.',
    print: 'Print / Save as PDF',
    back: 'Back to Today',
    date: 'Date',
    count: (n: number) => `${n} hearing${n === 1 ? '' : 's'}`,
    footer: 'Fill in what happened and the next date at court, then record them in Wakeel Pro the same day.',
  },
  ur: {
    title: 'روزانہ پیشی شیٹ',
    sr: 'نمبر',
    case: 'مقدمہ',
    stage: 'مرحلہ',
    last: 'پچھلی کارروائی',
    counsel: 'پیش ہونے والے',
    outcome: 'کارروائی · اگلی تاریخ',
    none: 'اس دن کوئی پیشی نہیں۔',
    noneBody: 'کوئی اور تاریخ منتخب کریں، یا مقدمات میں اگلی تاریخیں درج کریں۔',
    print: 'پرنٹ / PDF محفوظ کریں',
    back: 'آج پر واپس',
    date: 'تاریخ',
    count: (n: number) => (n === 1 ? '1 پیشی' : `${n} پیشیاں`),
    footer: 'عدالت میں کارروائی اور اگلی تاریخ لکھیں، پھر اسی دن وکیل پرو میں درج کریں۔',
  },
};

const URDU_FONT = "var(--urdu, 'Noto Nastaliq Urdu'), 'Noto Nastaliq Urdu', serif";
const urDate = (key: string) => {
  try {
    return new Intl.DateTimeFormat('ur-PK', { timeZone: 'Asia/Karachi', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${key}T12:00:00+05:00`));
  } catch {
    return formatPk(key);
  }
};
const enDate = (key: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${key}T12:00:00+05:00`));

function Sheet({ initial }: { initial: string }) {
  const [lang, setLang] = useState<Lang>('en');
  const [day, setDay] = useState(initial);
  const data = useData(async () => {
    const [rows, members, chamber] = await Promise.all([hearingsOn(day), listMembers(), getChamber()]);
    return { groups: daySheet(rows, members, day), total: rows.length, chamber };
  }, [day]);

  const t = T[lang];
  const ur = lang === 'ur';
  const font = ur ? { fontFamily: URDU_FONT } : undefined;

  return (
    <>
      <style>{`@media print { @page { size: A4 landscape; margin: 12mm; } .day-sheet { padding: 0 !important; border: 0 !important; box-shadow: none !important; } }`}</style>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/app/today/" className="inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink">
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {T.en.back}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm">
            <span className="text-ink-soft">{T.en.date}</span>
            <input type="date" className={`${inputCls} w-auto`} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} />
          </label>
          <div className="flex gap-1 rounded-xl border border-line bg-paper p-1" role="group" aria-label="Language">
            {(['en', 'ur'] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                aria-pressed={lang === l}
                className={`rounded-lg px-4 py-1.5 text-sm ${lang === l ? 'bg-night text-ivory' : 'hover:bg-line/50'}`}
                style={l === 'ur' ? { fontFamily: URDU_FONT } : undefined}
              >
                {l === 'en' ? 'EN' : 'اردو'}
              </button>
            ))}
          </div>
          <button type="button" className={btn.bronze} onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> <span style={font}>{t.print}</span>
          </button>
        </div>
      </div>

      {!data ? (
        <Loading />
      ) : (
        <article
          lang={ur ? 'ur' : 'en'}
          dir={ur ? 'rtl' : 'ltr'}
          className="print-area paper-sheet day-sheet mx-auto max-w-[1100px] rounded-2xl border border-line bg-white p-6 text-ink shadow-sm sm:p-10"
          style={ur ? { fontFamily: URDU_FONT, lineHeight: 2 } : undefined}
        >
          <header className="flex flex-wrap items-end justify-between gap-2 border-b-2 border-bronze pb-3">
            <div>
              <p className="font-serif text-xl font-bold" dir="auto">
                {data.chamber?.name}
              </p>
              <h1 className="text-base font-semibold text-bronze" style={font}>
                {t.title}
              </h1>
            </div>
            <p className="text-sm font-semibold">
              {ur ? urDate(day) : enDate(day)} · {t.count(data.total)}
            </p>
          </header>

          {data.groups.length === 0 ? (
            <div className="mt-8 print:hidden">
              <EmptyState title={t.none} body={t.noneBody} />
            </div>
          ) : (
            data.groups.map((g) => (
              <section key={`${g.court}-${g.room}`} className="mt-6 break-inside-avoid-page">
                <h2 className="mb-2 text-base font-bold" dir="auto">
                  {g.court}
                  {g.room && <span className="ms-2 font-normal text-ink-soft">{g.room}</span>}
                </h2>
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-ink/60 text-start">
                      <th className="w-10 py-1 pe-2 text-start font-semibold">{t.sr}</th>
                      <th className="py-1 pe-2 text-start font-semibold">{t.case}</th>
                      <th className="w-28 py-1 pe-2 text-start font-semibold">{t.stage}</th>
                      <th className="py-1 pe-2 text-start font-semibold">{t.last}</th>
                      <th className="w-28 py-1 pe-2 text-start font-semibold">{t.counsel}</th>
                      <th className="w-56 py-1 text-start font-semibold">{t.outcome}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.rows.map((r) => (
                      <tr key={r.caseId} className="break-inside-avoid border-b border-line align-top">
                        <td className="py-2 pe-2 tabular-nums">{r.srNo ?? '—'}</td>
                        <td className="py-2 pe-2" dir="auto">
                          <span className="font-semibold">{r.title}</span>
                          <span className="block text-xs text-ink-soft">{r.caseNo}</span>
                        </td>
                        <td className="py-2 pe-2" dir="auto">
                          {r.stage}
                        </td>
                        <td className="py-2 pe-2" dir="auto">
                          {r.last || '—'}
                        </td>
                        <td className="py-2 pe-2" dir="auto">
                          {r.counsel || '—'}
                        </td>
                        <td className="py-2">
                          <span className="block h-10 border-b border-dashed border-ink/40" aria-hidden />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))
          )}
          <p className="mt-6 text-xs text-ink-soft" style={font}>
            {t.footer}
          </p>
        </article>
      )}
    </>
  );
}

function WithDate() {
  const q = useSearchParams();
  const d = q.get('date') ?? '';
  return <Sheet initial={/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : todayKey()} />;
}

/** /app/print/day/?date=YYYY-MM-DD — every hearing of a day, by court and room, to print and fill in at court. */
export default function DaySheetPage() {
  return (
    <Suspense fallback={<Loading />}>
      <WithDate />
    </Suspense>
  );
}
