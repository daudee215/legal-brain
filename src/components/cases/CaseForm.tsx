'use client';

import { useState } from 'react';
import { pktDateKey, pktHhmm, pktIso } from '../../lib/dates';
import { useLang } from '../../lib/i18n';
import { addCase, addClient, updateCase } from '../../lib/mutations';
import { CASE_CATEGORIES, type Case, type CaseCategory, type Client, type Court, type Member } from '../../types';
import { ConflictHint } from '../clients/ConflictHint';
import { inputCls } from '../ui';
import { Field, FormModal } from '../ui/Modal';
import { ShareSwitch } from '../ui/Privacy';

const NEW_CLIENT = '__new';

/**
 * Add a case, or (with `initial`) edit one. Editing also offers the judge, stage, filing date and the
 * members assigned; adding keeps the short form (those are filled in later from the case page).
 */
export function CaseFormModal({
  courts,
  clients,
  members = [],
  initial,
  onClose,
  onSaved,
}: {
  courts: Court[];
  clients: Client[];
  members?: Member[];
  initial?: Case;
  onClose: () => void;
  onSaved: (c: Case) => void;
}) {
  const { t } = useLang();
  const editing = !!initial;
  const [title, setTitle] = useState(initial?.title ?? '');
  const [caseNo, setCaseNo] = useState(initial?.caseNo ?? '');
  const [category, setCategory] = useState<CaseCategory>(initial?.category ?? CASE_CATEGORIES[0]);
  const [courtId, setCourtId] = useState(initial?.courtId ?? courts[0]?.id ?? '');
  const [judge, setJudge] = useState(initial?.judge ?? '');
  const [stage, setStage] = useState(initial?.stage ?? '');
  const [filedOn, setFiledOn] = useState(initial?.filedOn ? pktDateKey(initial.filedOn) : '');
  const [date, setDate] = useState(initial?.nextHearing ? pktDateKey(initial.nextHearing) : '');
  const [time, setTime] = useState(initial?.nextHearing ? pktHhmm(initial.nextHearing) : '09:00');
  const [clientId, setClientId] = useState<string>(initial ? initial.clientId : NEW_CLIENT);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [assigned, setAssigned] = useState<string[]>(initial?.assignedTo ?? []);
  const [shared, setShared] = useState(!initial?.private);
  const [error, setError] = useState('');

  const save = () => {
    setError('');
    if (!title.trim()) return setError(t('edit.case.needTitle', undefined, 'Write the case title.'));
    if (!courtId) return setError(t('edit.case.needCourt', undefined, 'Pick the court.'));
    if (editing && members.length > 0 && assigned.length === 0) return setError(t('edit.case.needMember', undefined, 'Assign at least one member.'));
    try {
      let cid = clientId === NEW_CLIENT ? '' : clientId;
      if (clientId === NEW_CLIENT && clientName.trim()) {
        const court = courts.find((x) => x.id === courtId);
        cid = addClient({ name: clientName, phone: clientPhone, city: court?.city, ...(shared ? {} : { private: true }) }).id;
      }
      const nextHearing = date ? pktIso(date, time || '09:00') : undefined;
      if (initial) {
        updateCase(initial.id, {
          title,
          caseNo,
          category,
          courtId,
          judge,
          stage,
          filedOn: filedOn || initial.filedOn,
          nextHearing,
          clientId: cid,
          ...(members.length ? { assignedTo: assigned } : {}),
          ...(shared !== !initial.private ? { private: !shared } : {}),
        });
        const saved: Case = { ...initial, title: title.trim(), caseNo: caseNo.trim(), category, courtId, judge: judge.trim(), stage: stage.trim(), nextHearing, clientId: cid };
        if (shared) delete saved.private;
        else saved.private = true;
        onSaved(saved);
      } else {
        onSaved(addCase({ title, caseNo, category, courtId, clientId: cid, nextHearing, ...(shared ? {} : { private: true }) }));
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
            {courts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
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
            <Field label={t('edit.case.filedOn', undefined, 'Filed on')}>
              <input type="date" className={inputCls} value={filedOn} onChange={(e) => setFiledOn(e.target.value)} />
            </Field>
            <span className="hidden sm:block" />
          </>
        )}
        <Field label={t('edit.case.nextHearing', undefined, 'Next hearing')}>
          <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t('edit.case.time', undefined, 'Time')}>
          <input type="time" className={inputCls} value={time} onChange={(e) => setTime(e.target.value)} disabled={!date} />
        </Field>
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
        <ConflictHint names={clientId === NEW_CLIENT ? [clientName] : []} title={editing ? '' : title} ignoreClientId={clientId === NEW_CLIENT ? undefined : clientId} />
      </div>
    </FormModal>
  );
}
