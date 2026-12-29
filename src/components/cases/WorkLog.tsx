'use client';

import { Clock, Download, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { btn, Card, CardTitle, EmptyState, inputCls } from '../ui';
import { errorText } from '../ui/errorText';
import { iconBtnCls } from '../ui/Modal';
import { useToast } from '../ui/Toast';
import { formatDate, todayKey } from '../../lib/dates';
import { downloadBlob } from '../../lib/files';
import { useLang } from '../../lib/i18n';
import { addWork, deleteWork } from '../../lib/mutations';
import { hm, parseDuration, totalMinutes, workCsv } from '../../lib/workLog';
import type { Case, Member } from '../../types';

/** "2 h 30 min", "2 h" or "45 min". */
export function useDuration() {
  const { t } = useLang();
  return (minutes: number) => {
    const { h, m } = hm(minutes);
    return h && m ? t('work.hm', { h, m }) : h ? t('work.h', { h }) : t('work.m', { m });
  };
}

export function WorkLog({ c, members, canEdit }: { c: Case; members: Member[]; canEdit: boolean }) {
  const { t } = useLang();
  const toast = useToast();
  const dur = useDuration();
  const [date, setDate] = useState(todayKey());
  const [time, setTime] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const work = [...(c.work ?? [])].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const total = totalMinutes(c.work);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const minutes = parseDuration(time);
    if (minutes === null) return setErr(t('work.badTime'));
    try {
      addWork(c.id, { date, minutes, note });
      setTime('');
      setNote('');
      setErr('');
      toast.show(t('work.added'));
    } catch (x) {
      setErr(errorText(x, t));
    }
  }

  return (
    <Card>
      <CardTitle
        action={
          work.length > 0 ? (
            <button
              type="button"
              className="inline-flex items-center gap-1 text-sm text-bronze hover:underline"
              onClick={() => downloadBlob(new Blob(['﻿' + workCsv(work, members)], { type: 'text/csv' }), `work-log-${c.fileNo?.replace('/', '-') ?? c.id}.csv`, 'text/csv')}
            >
              <Download className="h-4 w-4" aria-hidden /> {t('work.csv')}
            </button>
          ) : undefined
        }
      >
        {t('work.title')} {total > 0 && <span className="text-sm font-normal text-ink-soft">{t('work.total', { time: dur(total) })}</span>}
      </CardTitle>

      {canEdit && (
        <form onSubmit={submit} className="mb-5 grid gap-3 rounded-xl border border-line bg-cream/40 p-3 sm:grid-cols-[9rem_8rem_1fr_auto] sm:items-end">
          <label className="text-sm">
            <span className="mb-1 block font-medium">{t('work.date')}</span>
            <input type="date" className={inputCls} value={date} max={todayKey()} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">{t('work.time')}</span>
            <input className={inputCls} value={time} placeholder={t('work.timeHint')} onChange={(e) => setTime(e.target.value)} required inputMode="decimal" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">{t('work.note')}</span>
            <input className={inputCls} value={note} placeholder={t('work.notePh')} onChange={(e) => setNote(e.target.value)} required maxLength={300} />
          </label>
          <button type="submit" className={btn.primary}>
            <Clock className="h-4 w-4" aria-hidden /> {t('work.add')}
          </button>
          {err && (
            <p role="alert" className="text-sm text-danger sm:col-span-4">
              {err}
            </p>
          )}
        </form>
      )}

      {work.length === 0 ? (
        <EmptyState title={t('work.empty')} body={t('work.emptyHint')} />
      ) : (
        <ul className="divide-y divide-line">
          {work.map((w) => (
            <li key={w.id} className="flex items-start gap-3 py-2.5">
              <span className="w-24 shrink-0 text-sm tabular-nums text-ink-soft">{formatDate(w.date)}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm">{w.note}</p>
                <p className="text-xs text-ink-soft">{t('work.by', { name: members.find((m) => m.id === w.by)?.name ?? '—' })}</p>
              </div>
              <span className="shrink-0 text-sm font-medium tabular-nums">{dur(w.minutes)}</span>
              {canEdit && (
                <button
                  type="button"
                  className={iconBtnCls}
                  aria-label={t('work.deleteAria', { date: formatDate(w.date) })}
                  onClick={() => {
                    deleteWork(c.id, w.id);
                    toast.show(t('work.deleted'));
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {toast.node}
    </Card>
  );
}
