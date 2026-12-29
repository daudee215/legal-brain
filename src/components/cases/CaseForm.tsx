'use client';

import { useState } from 'react';
import { addDays, formatClock, formatDate, isRealDate, LAST_DAY, pktDateKey, pktHhmm, pktIso, todayKey } from '../../lib/dates';
import { useLang } from '../../lib/i18n';
import { CourtOptions } from './CourtOptions';
import { addCase, addClient, sameFileNo, updateCase } from '../../lib/mutations';
import { isClosed } from '../../lib/nextHearing';
import { getDb } from '../../lib/store';
import { CASE_CATEGORIES, CASE_STATUSES, type Case, type CaseCategory, type CaseStatus, type Client, type Court, type Member } from '../../types';
import { ConflictHint } from '../clients/ConflictHint';
import { useRole } from '../shell/RoleProvider';
import { inputCls } from '../ui';
import { Field, FormModal } from '../ui/Modal';
import { ShareSwitch } from '../ui/Privacy';

const NEW_CLIENT = '__new';

/** The name of each field in `edit.case.*`, for saying what someone else changed. */
const FIELD: Partial<Record<keyof Case, string>> = {
  title: 'caseTitle',
  caseNo: 'caseNo',
  category: 'category',
  courtId: 'court',
  judge: 'judge',
  stage: 'stage',
  status: 'status',
  result: 'result',
  filedOn: 'filedOn',
  fileNo: 'fileNo',
  nextHearing: 'nextHearing',
  clientId: 'client',
  assignedTo: 'assigned',
};

/**
 * Add a case, or (with `initial`) edit one. Editing also offers the judge, stage, status, file number and the
 * members assigned; adding keeps the short form (those are filled in later from the case page).
 * An edit saves only the fields changed here, so it never undoes an outcome recorded while the form was open;
 * when someone else changed the same field meanwhile, it shows the newer value and asks for a second press.
 */
export function CaseFormModal({
  courts,
  clients,
  members = [],
  initial: live,
  reopen = false,
  onClose,
  onSaved,
}: {
  courts: Court[];
  clients: Client[];
  members?: Member[];
  initial?: Case;
  /** Open a closed case with its status already set back to open, to be checked and saved. */
  reopen?: boolean;
  onClose: () => void;
  /** `reopened`: the case was closed, and its new hearing date opened it again. */
  onSaved: (c: Case, reopened?: boolean) => void;
}) {
  const { t } = useLang();
  const { role } = useRole();
  // The case as it was when the form opened: what is typed is compared with this, not with a newer copy.
  const [initial] = useState(live);
  const editing = !!initial;
  const [title, setTitle] = useState(initial?.title ?? '');
  const [caseNo, setCaseNo] = useState(initial?.caseNo ?? '');
  const [category, setCategory] = useState<CaseCategory>(initial?.category ?? CASE_CATEGORIES[0]);
  const [courtId, setCourtId] = useState(initial?.courtId ?? '');
  const [judge, setJudge] = useState(initial?.judge ?? '');
  const [stage, setStage] = useState(initial?.stage ?? '');
  const [status, setStatus] = useState<CaseStatus>(!initial || reopen ? 'pending' : initial.status);
  const [result, setResult] = useState(initial?.result ?? '');
  const filedWas = initial?.filedOn && !initial.filedOnUnknown ? pktDateKey(initial.filedOn) : '';
  const dateWas = initial?.nextHearing ? pktDateKey(initial.nextHearing) : '';
  const timeWas = initial?.nextHearing ? pktHhmm(initial.nextHearing) : '09:00';
  const unreadable = !!initial?.nextHearing && !dateWas;
  const [filedOn, setFiledOn] = useState(filedWas);
  const [date, setDate] = useState(dateWas);
  const [time, setTime] = useState(timeWas);
  const [fileNo, setFileNo] = useState(initial?.fileNo ?? '');
  const [clientId, setClientId] = useState<string>(initial ? initial.clientId : NEW_CLIENT);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [assigned, setAssigned] = useState<string[]>(initial?.assignedTo ?? []);
  const [shared, setShared] = useState(!initial?.private);
  const [error, setError] = useState('');
  /** The newer values already shown to the person: a second press on Save goes ahead. */
  const [told, setTold] = useState('');
  const today = todayKey();
  const closed = isClosed({ status });
  const closing = !!initial && closed && !isClosed(initial);
  const newDate = !closing && date !== dateWas && isRealDate(date);
  const clash = initial ? sameFileNo(initial.id, fileNo.trim()) : null;
  const clashText = clash ? t('edit.case.sameFileNo', { no: fileNo.trim(), title: clash.title }) : '';
  // Only a senior's fees are the chamber's: anyone else who shares a private case keeps theirs (lib/privateSplit.ts).
  const feesStay = !!initial?.private && shared && role !== 'senior' && [...getDb().fees, ...getDb().expenses].some((x) => x.caseId === initial.id);

  /** What someone else has changed since the form opened, in the fields about to be saved: 'Next hearing: 5 Jan 2027, 09:00 AM'. */
  const changedSince = (was: Case, change: Partial<Case>) => {
    const now = getDb().cases.find((x) => x.id === was.id);
    if (!now) return '';
    const val = (x: unknown) => JSON.stringify(x || '');
    const show = (k: keyof Case) => {
      if (k === 'nextHearing') return now.nextHearing ? `${formatDate(now.nextHearing)}, ${formatClock(now.nextHearing)}` : t('case.notFixed');
      if (k === 'filedOn') return formatDate(now.filedOn);
      if (k === 'courtId') return courts.find((x) => x.id === now.courtId)?.name;
      if (k === 'clientId') return getDb().clients.find((x) => x.id === now.clientId)?.name;
      if (k === 'assignedTo') return members.filter((m) => now.assignedTo.includes(m.id)).map((m) => m.name).join(', ');
      if (k === 'category') return t(`cat.${now.category}`, undefined, now.category);
      if (k === 'status') return t(`status.${now.status}`, undefined, now.status);
      return String(now[k] ?? '');
    };
    return (Object.keys(change) as (keyof Case)[])
      .filter((k) => FIELD[k] && val(now[k]) !== val(was[k]) && val(now[k]) !== val(change[k]))
      .map((k) => `${t(`edit.case.${FIELD[k]}`)}: ${show(k) || '—'}`)
      .join('; ');
  };

  const save = () => {
    setError('');
    if (!title.trim()) return setError(t('edit.case.needTitle', undefined, 'Write the case title.'));
    if (!courtId) return setError(t('edit.case.needCourt', undefined, 'Pick the court.'));
    if (editing && members.length > 0 && assigned.length === 0) return setError(t('edit.case.needMember', undefined, 'Assign at least one member.'));
    if (filedOn && filedOn !== filedWas && !isRealDate(filedOn)) return setError(t('edit.case.badFiled'));
    if (!closing && date && date !== dateWas && !isRealDate(date)) return setError(t('edit.case.badNext'));
    const newFileNo = !!initial?.fileNo && fileNo.trim() !== initial.fileNo && !!fileNo.trim();
    if (newFileNo && clash) return setError(clashText);
    const nextHearing = date ? pktIso(date, time || '09:00') : undefined;
    const team = (ids: string[]) => [...ids].sort().join();
    const change: Partial<Case> = !initial
      ? {}
      : {
          ...(title !== initial.title ? { title } : {}),
          ...(caseNo !== initial.caseNo ? { caseNo } : {}),
          ...(category !== initial.category ? { category } : {}),
          ...(courtId !== initial.courtId ? { courtId } : {}),
          ...(judge !== initial.judge ? { judge } : {}),
          ...(stage !== initial.stage ? { stage } : {}),
          ...(status !== initial.status ? { status } : {}),
          ...(closed && result !== (initial.result ?? '') ? { result } : {}),
          ...(filedOn && filedOn !== filedWas ? { filedOn } : {}),
          ...(newFileNo ? { fileNo } : {}),
          ...(!closing && (date !== dateWas || (date && time !== timeWas) || unreadable) ? { nextHearing } : {}),
          ...(members.length && team(assigned) !== team(initial.assignedTo) ? { assignedTo: assigned } : {}),
          ...(shared !== !initial.private ? { private: !shared } : {}),
        };
    if (initial) {
      const newer = changedSince(initial, { ...change, ...(clientId !== initial.clientId ? { clientId } : {}), ...(closing ? { nextHearing: undefined } : {}) });
      if (newer && newer !== told) {
        setTold(newer);
        return setError(t('edit.case.changedSince', { what: newer }));
      }
      if (change.private && !window.confirm(t('edit.case.takePrivate'))) return;
    }
    try {
      let cid = clientId === NEW_CLIENT ? '' : clientId;
      if (clientId === NEW_CLIENT && clientName.trim()) {
        const court = courts.find((x) => x.id === courtId);
        cid = addClient({ name: clientName, phone: clientPhone, city: court?.city, ...(shared ? {} : { private: true }) }).id;
        // If the case is refused below, the next press on Save uses this client instead of adding a second one.
        setClientId(cid);
      }
      if (initial) {
        const saved = updateCase(initial.id, { ...change, ...(cid !== initial.clientId ? { clientId: cid } : {}) });
        onSaved(saved, isClosed(initial) && !isClosed(saved));
      } else {
        onSaved(addCase({ title, caseNo, category, courtId, clientId: cid, nextHearing, ...(filedOn ? { filedOn } : {}), ...(shared ? {} : { private: true }) }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('edit.case.couldNotSave', undefined, 'Could not save the case'));
    }
  };

  return (
    <FormModal
      title={editing ? t('edit.case.title', undefined, 'Edit case') : t('cases.addTitle')}
      label={editing ? t('edit.case.title', undefined, 'Edit case') : t('cases.add')}
      onClose={onClose}
      onSubmit={save}
      error={error}
      submitLabel={editing ? t('edit.save', undefined, 'Save changes') : t('cases.saveCase')}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('edit.case.caseTitle', undefined, 'Case title')} className="sm:col-span-2">
          <input className={inputCls} placeholder="e.g. Ahmed v. The State" required value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t('edit.case.caseNo', undefined, 'Case no.')}>
          <input className={inputCls} placeholder="e.g. W.P. 1234/2026" value={caseNo} onChange={(e) => setCaseNo(e.target.value)} />
        </Field>
        <Field label={t('edit.case.category', undefined, 'Category')}>
          <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value as CaseCategory)}>
            {CASE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {t(`cat.${c}`, undefined, c)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('edit.case.court', undefined, 'Court')} className="sm:col-span-2">
          <select className={inputCls} value={courtId} onChange={(e) => setCourtId(e.target.value)} required>
            {!initial?.courtId && <option value="">{t('edit.case.pickCourt')}</option>}
            <CourtOptions courts={courts} />
          </select>
        </Field>
        {editing && (
          <>
            <Field label={t('edit.case.judge', undefined, 'Judge / Bench')}>
              <input className={inputCls} placeholder="e.g. Single Bench-IX" value={judge} onChange={(e) => setJudge(e.target.value)} />
            </Field>
            <Field label={t('edit.case.stage', undefined, 'Stage')}>
              <input className={inputCls} placeholder="e.g. Arguments" value={stage} onChange={(e) => setStage(e.target.value)} />
            </Field>
            <Field label={t('edit.case.status')} className={closed ? '' : 'sm:col-span-2'}>
              <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as CaseStatus)}>
                {CASE_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`status.${s}`, undefined, s)}
                  </option>
                ))}
              </select>
            </Field>
            {closed && (
              <Field label={t('edit.case.result')}>
                <input className={inputCls} value={result} onChange={(e) => setResult(e.target.value)} />
              </Field>
            )}
            {closing && dateWas >= today && <p className="rounded-lg bg-bronze/10 px-3 py-2 text-sm sm:col-span-2">{t('edit.case.closing', { date: formatDate(dateWas) })}</p>}
          </>
        )}
        <Field label={t('edit.case.filedOn', undefined, 'Filed on')}>
          <input type="date" className={inputCls} max={LAST_DAY} value={filedOn} onChange={(e) => setFiledOn(e.target.value)} />
        </Field>
        {initial?.fileNo && role === 'senior' ? (
          <Field label={t('edit.case.fileNo')}>
            <input className={inputCls} value={fileNo} onChange={(e) => setFileNo(e.target.value)} />
          </Field>
        ) : (
          <span className="hidden sm:block" />
        )}
        {clash && (
          <p className="flex flex-wrap items-center gap-2 rounded-lg bg-bronze/10 px-3 py-2 text-sm sm:col-span-2">
            <span>{clashText}</span>
            {role === 'senior' && (
              <button type="button" className="font-medium text-bronze hover:underline" onClick={() => setFileNo(clash.free)}>
                {t('edit.case.useFileNo', { no: clash.free })}
              </button>
            )}
          </p>
        )}
        {unreadable && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger sm:col-span-2">{t('edit.case.unreadable')}</p>}
        <Field label={t('edit.case.nextHearing', undefined, 'Next hearing')}>
          <input type="date" className={inputCls} max={LAST_DAY} value={date} onChange={(e) => setDate(e.target.value)} disabled={closing} />
        </Field>
        <Field label={t('edit.case.time', undefined, 'Time')}>
          <input type="time" className={inputCls} value={time} onChange={(e) => setTime(e.target.value)} disabled={!date || closing} />
        </Field>
        {newDate && (date < today || date > addDays(today, 3 * 365)) && (
          <p className="rounded-lg bg-bronze/10 px-3 py-2 text-sm sm:col-span-2">{t(date < today ? 'edit.case.passed' : 'edit.case.farDate')}</p>
        )}
        <Field label={t('edit.case.client', undefined, 'Client')} className="sm:col-span-2">
          <select className={inputCls} value={clientId} onChange={(e) => setClientId(e.target.value)}>
            {editing && <option value="">{t('edit.case.noClient', undefined, 'No client linked')}</option>}
            <option value={NEW_CLIENT}>{t('edit.case.newClient', undefined, 'New client…')}</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        {clientId === NEW_CLIENT && (
          <>
            <Field label={t('edit.case.clientName', undefined, 'Client name')}>
              <input className={inputCls} placeholder={t('edit.case.clientName', undefined, 'Client name')} value={clientName} onChange={(e) => setClientName(e.target.value)} />
            </Field>
            <Field label={t('edit.case.clientPhone', undefined, 'Client phone')}>
              <input className={inputCls} type="tel" inputMode="tel" placeholder="03xx-xxxxxxx" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} />
            </Field>
          </>
        )}
        {editing && members.length > 1 && (
          <fieldset className="text-sm sm:col-span-2">
            <legend className="mb-1 font-medium">{t('edit.case.assigned', undefined, 'Assigned to')}</legend>
            <div className="flex flex-wrap gap-2">
              {members.map((m) => {
                const on = assigned.includes(m.id);
                return (
                  <label key={m.id} className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 ${on ? 'border-bronze bg-bronze/10' : 'border-line'}`}>
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-bronze"
                      checked={on}
                      onChange={(e) => setAssigned((a) => (e.target.checked ? [...a, m.id] : a.filter((x) => x !== m.id)))}
                    />
                    {m.name}
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
        <ShareSwitch kind="case" shared={shared} onChange={setShared} className="sm:col-span-2" />
        {feesStay && <p className="rounded-lg bg-bronze/10 px-3 py-2 text-sm sm:col-span-2">{t('edit.case.feesStay')}</p>}
        <ConflictHint names={clientId === NEW_CLIENT ? [clientName] : []} title={editing ? '' : title} ignoreClientId={clientId === NEW_CLIENT ? undefined : clientId} />
      </div>
    </FormModal>
  );
}
