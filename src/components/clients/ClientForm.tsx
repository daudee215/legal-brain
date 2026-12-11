'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useLang } from '../../lib/i18n';
import { deleteClient, updateClient } from '../../lib/mutations';
import type { Client, MsgLang } from '../../types';
import { btn, inputCls } from '../ui';
import { attempt, Field, FormModal } from '../ui/Modal';

/** Mask a CNIC typed in full (35202-1234567-1 → 35202-*****-1); masked or other IDs (NTN…) pass through. */
export function maskCnic(v: string): string {
  const s = v.trim();
  const m = /^(\d{5})-?(\d{7})-?(\d)$/.exec(s);
  return m ? `${m[1]}-*****-${m[3]}` : s;
}

/** Edit a client's name, phone, city and (masked) CNIC, or delete the client. */
export function ClientFormModal({ client, caseCount, onClose, onDone }: { client: Client; caseCount: number; onClose: () => void; onDone: (msg: string) => void }) {
  const { t } = useLang();
  const [name, setName] = useState(client.name);
  const [phone, setPhone] = useState(client.phone);
  const [city, setCity] = useState(client.city);
  const [cnic, setCnic] = useState(client.cnicMasked);
  const [msgLang, setMsgLang] = useState<MsgLang>(client.msgLang ?? 'both');
  const [confirming, setConfirming] = useState(false);
  const [err, setErr] = useState('');

  return (
    <FormModal
      title={t('edit.client.title', undefined, 'Edit client')}
      onClose={onClose}
      error={err}
      onSubmit={() =>
        attempt(
          () => updateClient(client.id, { name, phone, city, cnicMasked: maskCnic(cnic), msgLang }),
          setErr,
          () => onDone(t('edit.client.saved', { name: name.trim() }, `Saved ${name.trim()}`)),
        )
      }
      extra={
        confirming ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span>
              {caseCount
                ? t('edit.client.confirmDeleteCases', { n: caseCount }, `Delete this client? Their ${caseCount} case(s) stay, with no client linked.`)
                : t('edit.client.confirmDelete', undefined, 'Delete this client?')}
            </span>
            <button
              type="button"
              className={`${btn.primary} bg-danger hover:bg-danger/90`}
              onClick={() => attempt(() => deleteClient(client.id), setErr, () => onDone(t('edit.client.deleted', undefined, 'Client deleted')))}
            >
              {t('edit.delete', undefined, 'Delete')}
            </button>
            <button type="button" className={btn.ghost} onClick={() => setConfirming(false)}>
              {t('edit.keep', undefined, 'Keep')}
            </button>
          </span>
        ) : (
          <button type="button" className={`${btn.ghost} text-danger`} onClick={() => setConfirming(true)}>
            <Trash2 className="h-4 w-4" aria-hidden /> {t('edit.client.delete', undefined, 'Delete client')}
          </button>
        )
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('edit.client.name', undefined, 'Client name')} className="sm:col-span-2">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t('edit.client.phone', undefined, 'Phone')}>
          <input className={inputCls} type="tel" dir="ltr" inputMode="tel" placeholder="03xx-xxxxxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <Field label={t('edit.client.city', undefined, 'City')}>
          <input className={inputCls} value={city} onChange={(e) => setCity(e.target.value)} />
        </Field>
        <Field label={t('edit.client.msgLang')} className="sm:col-span-2">
          <select className={inputCls} value={msgLang} onChange={(e) => setMsgLang(e.target.value as MsgLang)}>
            <option value="both">{t('edit.client.msgLang.both')}</option>
            <option value="ur">{t('edit.client.msgLang.ur')}</option>
            <option value="en">{t('edit.client.msgLang.en')}</option>
          </select>
        </Field>
        <Field label={t('edit.client.cnic', undefined, 'CNIC (masked)')} className="sm:col-span-2">
          <input className={inputCls} dir="ltr" placeholder="35202-*****-1" value={cnic} onChange={(e) => setCnic(e.target.value)} autoComplete="off" />
        </Field>
      </div>
      <p className="mt-3 text-xs text-ink-soft">{t('edit.client.cnicHint', undefined, 'Only the first five and last digit are kept; a full CNIC typed here is masked when saved.')}</p>
    </FormModal>
  );
}
