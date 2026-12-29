'use client';

import { AlertTriangle, CheckCircle2, ShieldCheck, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { conflictCheck } from '../../lib/conflicts';
import { useLang } from '../../lib/i18n';
import { getDb } from '../../lib/store';
import { useData } from '../../lib/useData';
import { Badge, Card, inputCls } from '../ui';

/** Type a prospective client or opposite party; see where the name already appears. */
export function ConflictCheck() {
  const { t } = useLang();
  const [name, setName] = useState('');
  const q = useDeferredValue(name);
  const db = useData(async () => getDb());
  const res = db && q.trim() ? conflictCheck(q, db) : null;
  const total = res ? res.clients.length + res.parties.length : 0;
  const opposing = res?.parties.filter((p) => p.opposing).length ?? 0;

  return (
    <Card className="mb-6">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-bronze" aria-hidden />
        <h2 className="text-lg font-semibold">{t('cc.title')}</h2>
      </div>
      <p className="mt-1 text-sm text-ink-soft">{t('cc.intro')}</p>
      <input
        className={`${inputCls} mt-3 sm:max-w-md`}
        placeholder={t('cc.placeholder')}
        aria-label={t('cc.aria')}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />

      {res && (
        <div className="mt-4" aria-live="polite">
          {total === 0 ? (
            <p className="flex items-center gap-2 rounded-xl border border-ok/30 bg-ok/10 px-3 py-2 text-sm text-ok">
              <CheckCircle2 className="h-4 w-4" aria-hidden /> {t('cc.noMatch', { q: q.trim() })}
            </p>
          ) : (
            <>
              <p className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm ${opposing ? 'border border-danger/30 bg-danger/10 text-danger' : 'border border-bronze/30 bg-bronze/10 text-ink'}`}>
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
                {total === 1 ? t('cc.found1') : t('cc.foundN', { n: total })}
                {opposing ? t('cc.against', { n: opposing }) : ''}
                {t('cc.review')}
              </p>
              <ul className="mt-3 space-y-2 text-sm">
                {res.clients.map(({ client, cases }) => (
                  <li key={client.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2">
                    <UserRound className="h-4 w-4 text-bronze" aria-hidden />
                    <span className="font-medium">{client.name}</span>
                    <Badge tone="bronze">{t('cc.existing')}</Badge>
                    <span className="text-ink-soft">
                      {cases.length === 1 ? t('cc.cases1') : t('cc.casesN', { n: cases.length })}
                      {client.phone && <> · <bdi dir="ltr">{client.phone}</bdi></>}
                    </span>
                  </li>
                ))}
                {res.parties.map((p) => (
                  <li key={`${p.case.id}-${p.side}`} className="flex flex-wrap items-center gap-2 rounded-xl border border-line px-3 py-2">
                    <span className="font-medium">{p.party}</span>
                    <Badge tone={p.side === 'respondent' ? 'ink' : 'neutral'}>{p.side === 'petitioner' ? t('cc.petitioner') : p.side === 'respondent' ? t('cc.respondent') : t('conflict.sideUnknown')}</Badge>
                    {p.opposing ? <Badge tone="danger">{t('cc.opposing')}</Badge> : p.ourClient ? <Badge tone="ok">{t('cc.sameSide')}</Badge> : null}
                    <span className="w-full text-ink-soft sm:w-auto">
                      {t('cc.in')}{' '}
                      <Link href={`/app/case/?id=${p.case.id}`} className="underline-offset-2 hover:text-bronze hover:underline">
                        {p.case.title}
                      </Link>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

export default ConflictCheck;
