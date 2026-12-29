'use client';

import { AlertTriangle, CheckCircle2, Cloud, CloudOff, Database, Download, FileSpreadsheet, HardDrive, RotateCcw, Upload } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { CourtOptions } from '../../../components/cases/CourtOptions';
import { Badge, btn, Card, CardTitle, inputCls } from '../../../components/ui';
import { ConfirmDialog, type Confirm } from '../../../components/ui/ConfirmDialog';
import { errorText } from '../../../components/ui/errorText';
import { Loading } from '../../../components/ui/Loading';
import { useToast } from '../../../components/ui/Toast';
import { formatDate, formatClock } from '../../../lib/dates';
import { cellText, FIELDS, guessMapping, parseCsv, planImport, runImport, type Cell, type DateOrder, type Field, type ImportPlan, type ImportSummary, type Mapping } from '../../../lib/importCases';
import { exportBackup, getDb, getMode, importBackup, startFresh } from '../../../lib/store';
import { useData } from '../../../lib/useData';
import { useLang } from '../../../lib/i18n';
import { cloudEnabled } from '../../../lib/cloud/client';
import { filesToKeep, forgetUnlistedFiles } from '../../../lib/cloud/forgetOnSignOut';
import { storageUsed } from '../../../lib/cloud/storage';
import { CloudSignInCard, CloudSyncCard } from './CloudCards';

function savedAt(): string | null {
  try {
    const raw = window.localStorage.getItem('lb.db.v1');
    return raw ? ((JSON.parse(raw) as { savedAt?: string }).savedAt ?? null) : null;
  } catch {
    return null;
  }
}

function downloadText(name: string, text: string, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** One thing to look at before (or after) an import, with the rows it is about. */
function Notice({ warn, text, items = [], children }: { warn?: boolean; text: string; items?: string[]; children?: React.ReactNode }) {
  return (
    <div className={`rounded-xl border p-3 text-sm ${warn ? 'border-danger/40 bg-danger/5' : 'border-line bg-cream/40'}`}>
      <p className="flex items-start gap-2 text-ink">
        {warn && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />}
        <span>{text}</span>
      </p>
      {items.length > 0 && (
        <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto ps-6 text-xs text-ink-soft">
          {items.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      )}
      {children}
    </div>
  );
}

function ImportCases({ onDone }: { onDone: (m: string) => void }) {
  const { t } = useLang();
  const [file, setFile] = useState<string>('');
  const [rows, setRows] = useState<Cell[][] | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<(ImportSummary & Pick<ImportPlan, 'skipped' | 'unread' | 'filedUnread'> & { left: number; moved: number; unsure: ImportPlan['clients']['unsure'] }) | null>(null);
  // The lawyer's answers about this file; cleared when another is chosen.
  const [order, setOrder] = useState<DateOrder | ''>('');
  const [courtFor, setCourtFor] = useState<Record<string, string>>({});
  const [keepDuplicates, setKeepDuplicates] = useState(false);
  const [useFileDates, setUseFileDates] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    setErr('');
    setSummary(null);
    setBusy(true);
    try {
      let data: Cell[][];
      if (/\.csv$/i.test(f.name) || f.type === 'text/csv') data = parseCsv(await f.text());
      else if (/\.xlsx$/i.test(f.name)) {
        const { readSheet } = await import('read-excel-file/browser');
        data = (await readSheet(f)) as Cell[][];
      } else throw new Error(t('data.badFile'));
      data = data.filter((r) => r.some((c) => cellText(c) !== ''));
      if (data.length < 2) throw new Error(t('data.tooShort'));
      setFile(f.name);
      setOrder('');
      setCourtFor({});
      setKeepDuplicates(false);
      setUseFileDates(false);
      setRows(data);
      setMapping(guessMapping(data[0].map(cellText)));
    } catch (x) {
      setErr(errorText(x, t) || t('data.cantRead'));
      setRows(null);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const headers = rows?.[0].map(cellText) ?? [];
  const body = rows?.slice(1) ?? [];
  const db = getDb();
  const plan = rows && mapping ? planImport(body, mapping, db.courts, { order: order || undefined, courtFor, keepDuplicates, cases: db.cases, clients: db.clients }) : null;
  const newer = plan?.already.filter((a) => a.newer) ?? [];
  const moves = useFileDates ? newer : [];
  const quoted = (x: { title: string; text: string }) => `${x.title} · “${x.text}”`;
  const named = (x: { title: string; caseNo: string }) => (x.caseNo ? `${x.title} · ${x.caseNo}` : x.title);
  const dateOr = (d?: string) => (d ? formatDate(d) : t('data.noDate'));

  const doImport = () => {
    if (!plan) return;
    try {
      const s = runImport(plan.rows, moves);
      setSummary({ ...s, skipped: plan.skipped, unread: plan.unread, filedUnread: plan.filedUnread, unsure: plan.clients.unsure, left: plan.already.length, moved: moves.length });
      setRows(null);
      setMapping(null);
      onDone(t('data.imported', { n: s.cases }));
    } catch (x) {
      setErr(errorText(x, t));
    }
  };

  return (
    <Card>
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <FileSpreadsheet className="h-5 w-5 text-bronze" aria-hidden /> {t('data.importTitle')}
        </span>
      </CardTitle>
      <p className="text-sm text-ink-soft">{t('data.importIntro')}</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className={`${btn.primary} cursor-pointer`}>
          <Upload className="h-4 w-4" aria-hidden /> {busy ? t('data.reading') : t('data.choose')}
          <input ref={input} type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        {file && rows && <span className="text-sm text-ink-soft">{t('data.rows', { name: file, n: body.length })}</span>}
      </div>
      {err && <p className="mt-3 text-sm text-danger">{err}</p>}

      {rows && mapping && plan && (
        <div className="mt-5 space-y-5">
          <div>
            <h3 className="mb-2 text-sm font-semibold">{t('data.step1')}</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {FIELDS.map((f) => (
                <label key={f.id} className="text-xs text-ink-soft">
                  {t(`data.field.${f.id}`, undefined, f.label)}
                  {f.required ? ' *' : ''}
                  <select
                    className={`${inputCls} mt-1`}
                    value={mapping[f.id]}
                    onChange={(e) => {
                      setMapping({ ...mapping, [f.id as Field]: Number(e.target.value) });
                      if (f.id === 'nextHearing' || f.id === 'filedOn') setOrder('');
                    }}
                  >
                    <option value={-1}>{t('data.notInFile')}</option>
                    {headers.map((h, i) => (
                      <option key={i} value={i}>
                        {h || t('data.column', { n: i + 1 })}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-sm font-semibold">{t('data.step2')}</h3>
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="bg-cream/60 uppercase tracking-wide text-ink-soft">
                  <tr>
                    {(['title', 'caseNo', 'court', 'category', 'filedOn', 'nextHearing', 'client'] as const).map((h) => (
                      <th key={h} className="px-3 py-2 font-medium">
                        {t(`data.field.${h}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {plan.rows.slice(0, 5).map((r, i) => (
                    <tr key={i} className="border-t border-line">
                      <td className="px-3 py-2 font-medium">{r.title}</td>
                      <td className="px-3 py-2">{r.caseNo || '—'}</td>
                      <td className="px-3 py-2">{r.courtName}</td>
                      <td className="px-3 py-2">{r.category}</td>
                      <td className="px-3 py-2">{r.filedOn ? formatDate(r.filedOn) : '—'}</td>
                      <td className="px-3 py-2">{r.nextHearing ? formatDate(r.nextHearing) : r.dateText ? <span className="text-danger">“{r.dateText}”</span> : '—'}</td>
                      <td className="px-3 py-2">
                        {r.clientName || '—'}
                        {r.clientPhone ? ` · ${r.clientPhone}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-ink-soft">
              {plan.rows.length === 1 ? t('data.ready1') : t('data.readyN', { n: plan.rows.length })}
              {plan.skipped.length ? t('data.skip', { n: plan.skipped.length }) : ''}
              {t('data.courtNote')}
            </p>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold">{t('data.step3')}</h3>
            {mapping.nextHearing < 0 && <Notice warn text={t('data.noDateCol')} />}
            {(plan.dates.mixed || plan.dates.order === 'mdy' || order) && (
              <Notice
                warn={plan.dates.mixed && !order}
                text={
                  plan.dates.mixed
                    ? t('data.orderMixed', { a: plan.dates.dayFirst ?? '', b: plan.dates.monthFirst ?? '' })
                    : t(plan.dates.order === 'mdy' ? 'data.orderMonth' : 'data.orderDay', { eg: plan.dates.monthFirst ?? '' })
                }
              >
                <label className="mt-2 block max-w-xs text-xs text-ink-soft">
                  {t('data.orderLabel')}
                  <select className={`${inputCls} mt-1`} value={order || (plan.dates.mixed ? '' : plan.dates.order)} onChange={(e) => setOrder(e.target.value as DateOrder | '')}>
                    {plan.dates.mixed && <option value="">{t('data.orderChoose')}</option>}
                    <option value="dmy">{t('data.orderDmy')}</option>
                    <option value="mdy">{t('data.orderMdy')}</option>
                  </select>
                </label>
              </Notice>
            )}
            {plan.skipped.length > 0 && <Notice warn text={t('data.untitled', { n: plan.skipped.length })} items={plan.skipped} />}
            {plan.unread.length > 0 && <Notice warn text={t('data.unread', { n: plan.unread.length })} items={plan.unread.map(quoted)} />}
            {plan.filedUnread.length > 0 && <Notice warn text={t('data.filedUnread', { n: plan.filedUnread.length })} items={plan.filedUnread.map(quoted)} />}
            {plan.dates.swapped && <Notice warn text={t('data.swapped')} />}
            {plan.dates.past * 2 > plan.dates.read && <Notice warn text={t('data.past', { past: plan.dates.past, n: plan.dates.read, col: headers[mapping.nextHearing] || t('data.column', { n: mapping.nextHearing + 1 }) })} />}
            {plan.words.length > 0 && <Notice text={t('data.words', { list: plan.words.map((w) => `“${w.text}” (${w.n})`).join(', ') })} />}

            {plan.already.length > 0 && (
              <Notice text={t('data.already', { n: plan.already.length })} items={plan.already.map((a) => (a.date && a.date !== a.had ? `${named(a)} · ${t('data.alreadyDates', { had: dateOr(a.had), date: dateOr(a.date) })}` : named(a)))}>
                {newer.length > 0 && (
                  <label className="mt-2 flex items-center gap-2 text-ink">
                    <input type="checkbox" checked={useFileDates} onChange={(e) => setUseFileDates(e.target.checked)} /> {t('data.useFileDates', { n: newer.length })}
                  </label>
                )}
              </Notice>
            )}
            {plan.repeats.length > 0 && <Notice text={t('data.repeats', { n: plan.repeats.length })} items={plan.repeats.map(named)} />}
            {(plan.already.length > 0 || plan.repeats.length > 0 || keepDuplicates) && (
              <label className="flex items-center gap-2 text-sm text-ink">
                <input type="checkbox" checked={keepDuplicates} onChange={(e) => setKeepDuplicates(e.target.checked)} /> {t('data.keepDuplicates')}
              </label>
            )}

            {plan.clients.separate.length > 0 && <Notice text={t('data.clientsSeparate', { names: plan.clients.separate.join(', ') })} />}
            {plan.clients.joined.length > 0 && <Notice text={t('data.clientsJoined', { names: plan.clients.joined.join(', ') })} />}
            {plan.clients.unsure.length > 0 && <Notice warn text={t('data.clientsUnsure', { n: plan.clients.unsure.length })} items={plan.clients.unsure.map((u) => `${u.title} · ${u.name}`)} />}
            {[true, false].map((fixed) => {
              const list = plan.caseNos.filter((c) => c.fixed === fixed);
              return list.length > 0 && <Notice key={String(fixed)} warn={!fixed} text={t(fixed ? 'data.caseNoFixed' : 'data.caseNoOdd', { n: list.length })} items={list.map(named)} />;
            })}

            <Notice text={t('data.courts')}>
              <ul className="mt-2 max-h-72 space-y-2 overflow-y-auto">
                {plan.courts.map((c) => (
                  <li key={c.key} className="grid grid-cols-1 items-center gap-1 sm:grid-cols-2 sm:gap-3">
                    <span>
                      {c.text || t('data.courtBlank')} <span className="text-xs text-ink-soft">({c.n})</span> {!c.sure && !courtFor[c.key] && <Badge tone="danger">{t('data.courtCheck')}</Badge>}
                    </span>
                    <select className={inputCls} aria-label={t('data.courtFor', { name: c.text || t('data.courtBlank') })} value={c.courtId} onChange={(e) => setCourtFor({ ...courtFor, [c.key]: e.target.value })}>
                      <CourtOptions courts={db.courts} />
                    </select>
                  </li>
                ))}
              </ul>
            </Notice>
          </div>

          <div className="flex flex-wrap gap-2">
            <button className={btn.bronze} disabled={(plan.rows.length === 0 && moves.length === 0) || (plan.dates.mixed && !order)} onClick={doImport}>
              <CheckCircle2 className="h-4 w-4" aria-hidden />{' '}
              {plan.rows.length === 1 ? t('data.import1') : plan.rows.length === 0 && moves.length > 0 ? t('data.onlyDates', { n: moves.length }) : t('data.importN', { n: plan.rows.length })}
            </button>
            <button
              className={btn.ghost}
              onClick={() => {
                setRows(null);
                setMapping(null);
              }}
            >
              {t('data.cancel')}
            </button>
          </div>
        </div>
      )}

      {summary && (
        <div className="mt-5 rounded-xl border border-ok/30 bg-ok/10 p-4 text-sm" role="status">
          <p className="flex items-center gap-2 font-semibold text-ok">
            <CheckCircle2 className="h-4 w-4" aria-hidden /> {t('data.done')}
          </p>
          <ul className="mt-2 space-y-0.5 text-ink">
            <li>{t('data.casesAdded', { n: summary.cases })}</li>
            <li>{t('data.newClients', { n: summary.newClients })}</li>
            {summary.existingClients > 0 && <li>{t('data.oldClients', { n: summary.existingClients })}</li>}
            {summary.skipped.length > 0 && <li>{t('data.skipped', { n: summary.skipped.length })}</li>}
            {summary.left > 0 && <li>{t('data.alreadyLeft', { n: summary.left })}</li>}
            {summary.moved > 0 && <li>{t('data.datesChanged', { n: summary.moved })}</li>}
          </ul>
          {(summary.skipped.length > 0 || summary.unread.length > 0 || summary.filedUnread.length > 0 || summary.unsure.length > 0) && (
            <div className="mt-3 space-y-2">
              {summary.skipped.length > 0 && <Notice warn text={t('data.untitled', { n: summary.skipped.length })} items={summary.skipped} />}
              {summary.unread.length > 0 && <Notice warn text={t('data.unreadLeft', { n: summary.unread.length })} items={summary.unread.map(quoted)} />}
              {summary.filedUnread.length > 0 && <Notice warn text={t('data.filedUnread', { n: summary.filedUnread.length })} items={summary.filedUnread.map(quoted)} />}
              {summary.unsure.length > 0 && <Notice warn text={t('data.noClientLeft', { n: summary.unsure.length })} items={summary.unsure.map((u) => `${u.title} · ${u.name}`)} />}
            </div>
          )}
          <Link href="/app/cases/" className="mt-2 inline-block font-medium text-bronze hover:underline">
            {t('data.viewCases')}
          </Link>
        </div>
      )}
    </Card>
  );
}

function SettingsPageInner() {
  const toast = useToast();
  const { t } = useLang();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [err, setErr] = useState('');
  const restoreInput = useRef<HTMLInputElement>(null);
  /** The box in the Start fresh dialog. */
  const filesToo = useRef(false);
  const data = useData(async () => {
    const db = getDb();
    return { mode: getMode(), savedAt: savedAt(), cases: db.cases.length, clients: db.clients.length, chamber: db.chamber.name, storage: storageUsed(db.docs) };
  });

  if (!data) return <Loading label={t('data.loading')} />;
  const mine = data.mode === 'mine';
  const inCloud = data.mode === 'cloud';

  const download = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    downloadText(`wakeel-pro-backup-${stamp}.json`, exportBackup());
    toast.show(t('data.downloaded'));
  };

  const onRestore = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    if (restoreInput.current) restoreInput.current.value = '';
    setConfirm({
      title: t('data.restoreQ'),
      body: (
        <>
          <p>
            {t('data.restoreBody1')} <strong className="text-ink">{f.name}</strong>.
          </p>
          <p>{t('data.restoreBody2')}</p>
        </>
      ),
      confirm: t('data.restore'),
      danger: true,
      run: () => {
        try {
          importBackup(text);
          setErr('');
          toast.show(t('data.restored'));
        } catch (x) {
          setErr(errorText(x, t));
        }
      },
    });
  };

  return (
    <>
      <p className="mb-5 text-sm text-ink-soft">{t('data.intro')}</p>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          {inCloud ? (
            <CloudSyncCard chamber={data.chamber} cases={data.cases} clients={data.clients} storageBytes={data.storage} />
          ) : (
          <Card>
            <div className="flex flex-wrap items-start gap-4">
              <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${mine ? 'bg-ok/15 text-ok' : 'bg-bronze/15 text-bronze'}`}>
                <HardDrive className="h-6 w-6" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold">{mine ? t('data.savedHere') : t('data.nothingYet')}</h2>
                  <Badge tone={mine ? 'ok' : 'bronze'}>{mine ? t('data.saved') : t('data.empty')}</Badge>
                </div>
                <p className="mt-1 text-sm text-ink-soft">
                  {mine
                    ? data.savedAt
                      ? t('data.lastSaved', { date: formatDate(data.savedAt), time: formatClock(data.savedAt), cases: data.cases, clients: data.clients })
                      : t('data.counts', { cases: data.cases, clients: data.clients })
                    : t('data.firstHint')}
                </p>
              </div>
            </div>
            {mine && (
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  className={btn.ghost}
                  onClick={() => {
                    filesToo.current = false;
                    setConfirm({
                      title: t('data.freshQ'),
                      body: (
                        <>
                          <p>
                            <strong className="text-danger">{t('data.freshWarn')}</strong> {t('data.freshUndo')}
                          </p>
                          <p>{t('data.freshBody')}</p>
                          <label className="flex items-start gap-2 text-ink">
                            <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" onChange={(e) => (filesToo.current = e.target.checked)} /> {t('data.freshFiles')}
                          </label>
                        </>
                      ),
                      confirm: t('data.freshConfirm'),
                      danger: true,
                      run: () => {
                        startFresh();
                        // null: saved work here cannot be read, so no file is safe to delete
                        if (filesToo.current && !filesToKeep()) return toast.fail(t('data.freshFilesKept'));
                        if (filesToo.current) void forgetUnlistedFiles();
                        toast.show(t('data.freshDone'));
                      },
                    });
                  }}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden /> {t('data.fresh')}
                </button>
              </div>
            )}
          </Card>
          )}
          {!inCloud && cloudEnabled && <CloudSignInCard />}

          <Card>
            <CardTitle>
              <span className="inline-flex items-center gap-2">
                <Database className="h-5 w-5 text-bronze" aria-hidden /> {t('data.backup')}
              </span>
            </CardTitle>
            <p className="text-sm text-ink-soft">{t('data.backupIntro')}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className={btn.primary} onClick={download}>
                <Download className="h-4 w-4" aria-hidden /> {t('data.download')}
              </button>
              {!inCloud && (
                <label className={`${btn.ghost} cursor-pointer`}>
                  <Upload className="h-4 w-4" aria-hidden /> {t('data.restore')}
                  <input ref={restoreInput} type="file" accept=".json,application/json" className="sr-only" onChange={(e) => onRestore(e.target.files?.[0])} />
                </label>
              )}
            </div>
            {err && <p className="mt-3 text-sm text-danger">{err}</p>}
          </Card>

          <ImportCases onDone={toast.show} />
        </div>

        <Card className="h-fit">
          <CardTitle>{t('data.where')}</CardTitle>
          {inCloud ? (
            <ul className="space-y-4 text-sm">
              <li className="flex gap-3">
                <Cloud className="mt-0.5 h-5 w-5 shrink-0 text-bronze" aria-hidden />
                <p>
                  <strong>{t('data.cloud1')}</strong> {t('data.cloud1b')}
                </p>
              </li>
              <li className="flex gap-3">
                <HardDrive className="mt-0.5 h-5 w-5 shrink-0 text-bronze" aria-hidden />
                <p>
                  <strong>{t('data.cloud2')}</strong> {t('data.cloud2b')}
                </p>
              </li>
              <li className="flex gap-3">
                <Download className="mt-0.5 h-5 w-5 shrink-0 text-bronze" aria-hidden />
                <p>
                  <strong>{t('data.cloud3')}</strong> {t('data.cloud3b')}
                </p>
              </li>
            </ul>
          ) : (
          <ul className="space-y-4 text-sm">
            <li className="flex gap-3">
              <HardDrive className="mt-0.5 h-5 w-5 shrink-0 text-bronze" aria-hidden />
              <p>
                <strong>{t('data.local1')}</strong> {t('data.local1b')}
              </p>
            </li>
            <li className="flex gap-3">
              <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-bronze" aria-hidden />
              <p>
                <strong>{t('data.local2')}</strong> {cloudEnabled ? t('data.local2Cloud') : t('data.local2Solo')}
              </p>
            </li>
            <li className="flex gap-3">
              <Download className="mt-0.5 h-5 w-5 shrink-0 text-bronze" aria-hidden />
              <p>
                <strong>{t('data.local3')}</strong> {t('data.local3b')}
              </p>
            </li>
          </ul>
          )}
        </Card>
      </div>

      <ConfirmDialog c={confirm} onClose={() => setConfirm(null)} />
      {toast.node}
    </>
  );
}

/** The Data & Backup tab of Settings. */
export function DataBackup() {
  return <SettingsPageInner />;
}
