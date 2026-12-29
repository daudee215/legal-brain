'use client';

import { FileSpreadsheet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useRole } from '../shell/RoleProvider';
import { btn, inputCls } from '../ui';
import { FormModal } from '../ui/Modal';
import { useToast } from '../ui/Toast';
import { invoiceIssued, letterheadOf, nextInvoiceNumber, settingsOf } from '../../lib/chamberSettings';
import { addDays, todayKey } from '../../lib/dates';
import { downloadBlob } from '../../lib/files';
import { useLang } from '../../lib/i18n';
import { invoiceLines, invoiceNo, invoiceTotals, seriesNumber, unsetPayments } from '../../lib/invoice';
import { invoicePdf, type PdfLang } from '../../lib/pdfDocs';
import { getDb } from '../../lib/store';

/** A typed number further ahead than this is taken for a slip ("INV-2026-2026"): the series never moves back. */
const MAX_JUMP = 500;

const rs = (n: number) => `Rs ${n.toLocaleString('en-PK')}`;

/** Make an invoice for one client: pick cases, expenses and billed hours; numbered per year; English, Urdu or both. */
export function InvoiceButton({ clientId, clientName }: { clientId: string; clientName: string }) {
  const { t } = useLang();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={btn.ghost} onClick={() => setOpen(true)}>
        <FileSpreadsheet className="h-4 w-4" aria-hidden /> {t('inv.button')}
      </button>
      {open && (
        <InvoiceDialog
          clientId={clientId}
          clientName={clientName}
          onClose={() => setOpen(false)}
          onDone={(m) => {
            setOpen(false);
            toast.show(m);
          }}
        />
      )}
      {toast.node}
    </>
  );
}

function InvoiceDialog({ clientId, clientName, onClose, onDone }: { clientId: string; clientName: string; onClose: () => void; onDone: (m: string) => void }) {
  const { t, lang: appLang } = useLang();
  const { role, plan } = useRole();
  const db = getDb();
  const profile = settingsOf(db)?.profile ?? {};
  const year = Number(todayKey().slice(0, 4));
  const suggested = nextInvoiceNumber(db, year);
  const cases = db.cases.filter((c) => c.clientId === clientId);
  const hasWork = cases.some((c) => (c.work ?? []).length > 0);
  const [picked, setPicked] = useState<string[]>(cases.map((c) => c.id));
  const [expenses, setExpenses] = useState(true);
  const [rate, setRate] = useState('');
  const [from, setFrom] = useState('');
  const [no, setNo] = useState(invoiceNo(suggested, year));
  const [date, setDate] = useState(todayKey());
  const [dueDays, setDueDays] = useState('15');
  const [lang, setLang] = useState<PdfLang>(appLang === 'ur' ? 'ur' : 'en');
  const [received, setReceived] = useState('');
  const [err, setErr] = useState('');

  const lines = useMemo(
    () => invoiceLines({ cases, fees: db.fees ?? [], expenses: db.expenses ?? [] }, { caseIds: picked, expenses, hourlyRate: Number(rate) || 0, hoursFrom: from || undefined }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [picked, expenses, rate, from],
  );
  const unset = unsetPayments(db.fees ?? [], picked);
  const less = Math.min(unset, Number(received) || 0);
  const totals = invoiceTotals(lines, profile.taxRate, less);

  const typed = seriesNumber(no, year);
  const free = invoiceNo(suggested, year);
  /** The number the chamber's series counts on from, or null when this one does not belong to it. */
  const counted = typed !== null && typed - suggested <= MAX_JUMP ? typed : null;
  const noHint = !no.trim()
    ? ''
    : typed !== null && typed < suggested
      ? t('inv.noUsed', { no: no.trim(), free })
      : role !== 'senior'
        ? t('inv.noNotSaved', { no: no.trim() })
        : counted === null
          ? t('inv.noOwn', { free })
          : counted > suggested
            ? t('inv.noNext', { next: invoiceNo(counted + 1, year) })
            : '';

  async function make() {
    if (!lines.length) return setErr(t('inv.nothing'));
    if (!no.trim()) return setErr(t('inv.noNumber'));
    setErr('');
    try {
      const due = Number(dueDays) > 0 ? addDays(date, Number(dueDays)) : undefined;
      const bytes = await invoicePdf({
        chamberName: db.chamber.name,
        ...letterheadOf(db),
        clientName,
        invoiceNo: no.trim(),
        date,
        dueDate: due,
        lines,
        taxRate: profile.taxRate,
        less,
        taxName: profile.taxName,
        ntn: profile.ntn,
        strn: profile.strn,
        payTo: profile.payTo,
        lang,
      });
      downloadBlob(bytes, `Invoice ${no.trim()} ${clientName}.pdf`);
      // The chamber's series counts on from the number used, suggested or typed (and only a senior may save it).
      if (role === 'senior' && counted !== null) invoiceIssued(counted, year);
      onDone(t('inv.made', { no: no.trim() }));
    } catch (e) {
      setErr(e instanceof Error ? e.message : t('pdfur.error', undefined, 'Could not make the PDF'));
    }
  }

  const field = 'block text-sm';
  return (
    <FormModal title={t('inv.title', { name: clientName })} onClose={onClose} onSubmit={make} error={err} submitLabel={t('inv.download')} wide>
      <div className="space-y-4">
        <fieldset>
          <legend className="mb-1 text-sm font-medium">{t('inv.cases')}</legend>
          <ul className="space-y-1">
            {cases.map((c) => (
              <li key={c.id}>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))} />
                  {c.title} <span className="text-ink-soft">{c.caseNo}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={expenses} onChange={(e) => setExpenses(e.target.checked)} /> {t('inv.expenses')}
        </label>
        {hasWork && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={field}>
              <span className="mb-1 block font-medium">{t('inv.rate')}</span>
              <input className={inputCls} inputMode="numeric" value={rate} placeholder="5000" onChange={(e) => setRate(e.target.value.replace(/\D/g, ''))} />
            </label>
            <label className={field}>
              <span className="mb-1 block font-medium">{t('inv.hoursFrom')}</span>
              <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-4">
          <label className={`${field} sm:col-span-2`}>
            <span className="mb-1 block font-medium">{t('inv.no')}</span>
            <input className={inputCls} value={no} maxLength={30} onChange={(e) => setNo(e.target.value)} />
          </label>
          <label className={field}>
            <span className="mb-1 block font-medium">{t('inv.date')}</span>
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value || todayKey())} />
          </label>
          <label className={field}>
            <span className="mb-1 block font-medium">{t('inv.dueDays')}</span>
            <input className={inputCls} inputMode="numeric" value={dueDays} onChange={(e) => setDueDays(e.target.value.replace(/\D/g, ''))} />
          </label>
        </div>
        {noHint && (
          <p role="status" className="text-xs text-ink-soft">
            {noHint}
          </p>
        )}
        {unset > 0 && (
          <div>
            <label className={field}>
              <span className="mb-1 block font-medium">{t('inv.unset', { amount: rs(unset) })}</span>
              <input className={inputCls} inputMode="numeric" value={received} placeholder="0" onChange={(e) => setReceived(e.target.value.replace(/\D/g, ''))} />
            </label>
            <p className="mt-1 text-xs text-ink-soft">{t('inv.unsetHint')}</p>
          </div>
        )}
        <label className={field}>
          <span className="mb-1 block font-medium">{t('inv.lang')}</span>
          <select className={inputCls} value={lang} onChange={(e) => setLang(e.target.value as PdfLang)}>
            <option value="en">English</option>
            <option value="ur">اردو</option>
            <option value="both">English + اردو</option>
          </select>
        </label>
        <dl className="rounded-xl border border-line bg-cream/40 p-3 text-sm">
          <div className="flex justify-between">
            <dt>{t('inv.lines', { n: lines.length })}</dt>
            <dd className="tabular-nums">{rs(totals.taxable + totals.untaxed)}</dd>
          </div>
          {totals.tax > 0 && (
            <div className="flex justify-between">
              <dt>{t('inv.tax', { rate: profile.taxRate ?? 0 })}</dt>
              <dd className="tabular-nums">{rs(totals.tax)}</dd>
            </div>
          )}
          {totals.less > 0 && (
            <div className="flex justify-between">
              <dt>{t('inv.less')}</dt>
              <dd className="tabular-nums">- {rs(totals.less)}</dd>
            </div>
          )}
          <div className="mt-1 flex justify-between border-t border-line pt-1 font-semibold">
            <dt>{t('inv.total')}</dt>
            <dd className="tabular-nums">{rs(totals.total)}</dd>
          </div>
          {!profile.taxRate && <p className="mt-2 text-xs text-ink-soft">{t(plan === 'solo' ? 'inv.noTaxHintSolo' : 'inv.noTaxHint')}</p>}
        </dl>
      </div>
    </FormModal>
  );
}
