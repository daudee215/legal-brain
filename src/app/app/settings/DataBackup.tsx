'use client';

import { CheckCircle2, Cloud, CloudOff, Database, Download, FileSpreadsheet, HardDrive, RotateCcw, Upload } from 'lucide-react';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { Badge, btn, Card, CardTitle, inputCls } from '../../../components/ui';
import { ConfirmDialog, type Confirm } from '../../../components/ui/ConfirmDialog';
import { Loading } from '../../../components/ui/Loading';
import { useToast } from '../../../components/ui/Toast';
import { formatDate, formatClock } from '../../../lib/dates';
import { cellText, FIELDS, guessMapping, parseCsv, planImport, runImport, type Cell, type Field, type ImportSummary, type Mapping } from '../../../lib/importCases';
import { exportBackup, getDb, getMode, importBackup, startFresh } from '../../../lib/store';
import { useData } from '../../../lib/useData';
import { useLang } from '../../../lib/i18n';
import { cloudEnabled } from '../../../lib/cloud/client';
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

function ImportCases({ onDone }: { onDone: (m: string) => void }) {
  const { t } = useLang();
  const [file, setFile] = useState<string>('');
  const [rows, setRows] = useState<Cell[][] | null>(null);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<(ImportSummary & { skipped: number }) | null>(null);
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
      setRows(data);
      setMapping(guessMapping(data[0].map(cellText)));
    } catch (x) {
      setErr((x as Error).message || t('data.cantRead'));
      setRows(null);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const headers = rows?.[0].map(cellText) ?? [];
  const body = rows?.slice(1) ?? [];
  const plan = rows && mapping ? planImport(body, mapping, getDb().courts) : null;

  const doImport = () => {
    if (!plan) return;
    try {
      const s = runImport(plan.rows, getDb());
      setSummary({ ...s, skipped: plan.skipped });
      setRows(null);
      setMapping(null);
      onDone(t('data.imported', { n: s.cases }));
    } catch (x) {
      setErr((x as Error).message);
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
                  <select className={`${inputCls} mt-1`} value={mapping[f.id]} onChange={(e) => setMapping({ ...mapping, [f.id as Field]: Number(e.target.value) })}>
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
                    {(['title', 'caseNo', 'court', 'category', 'nextHearing', 'client'] as const).map((h) => (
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
                      <td className="px-3 py-2">{r.nextHearing ? formatDate(r.nextHearing) : '—'}</td>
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
              {plan.skipped ? t('data.skip', { n: plan.skipped }) : ''}
              {t('data.courtNote')}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button className={btn.bronze} disabled={plan.rows.length === 0} onClick={doImport}>
              <CheckCircle2 className="h-4 w-4" aria-hidden /> {plan.rows.length === 1 ? t('data.import1') : t('data.importN', { n: plan.rows.length })}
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
            {summary.skipped > 0 && <li>{t('data.skipped', { n: summary.skipped })}</li>}
          </ul>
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
          setErr((x as Error).message);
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
                  onClick={() =>
                    setConfirm({
                      title: t('data.freshQ'),
                      body: (
                        <>
                          <p>
                            <strong className="text-danger">{t('data.freshWarn')}</strong> {t('data.freshUndo')}
                          </p>
                          <p>{t('data.freshBody')}</p>
                        </>
                      ),
                      confirm: t('data.freshConfirm'),
                      danger: true,
                      run: () => {
                        startFresh();
                        toast.show(t('data.freshDone'));
                      },
                    })
                  }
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
