'use client';

import { Cloud, CloudOff, LogIn, LogOut, RefreshCw, Users } from 'lucide-react';
import Link from 'next/link';
import { useCloud } from '../../../components/shell/CloudProvider';
import { Badge, btn, Card, CardTitle } from '../../../components/ui';
import { formatBytes, PLAN_BYTES, WARN_BYTES } from '../../../lib/cloud/storage';
import { hasUnsyncedChanges } from '../../../lib/cloud/sync';
import { useLang } from '../../../lib/i18n';

const LABEL = { off: 'Off', loading: 'Connecting…', saved: 'Saved', saving: 'Saving…', offline: 'Offline', error: 'Problem' } as const;

/** Signed in to a shared chamber: where things stand. */
export function CloudSyncCard({ chamber, cases, clients, storageBytes = 0 }: { chamber: string; cases: number; clients: number; storageBytes?: number }) {
  const { sync, email, signOut } = useCloud();
  const { t } = useLang();
  const bad = sync.status === 'offline' || sync.status === 'error';
  const out = async () => {
    if (hasUnsyncedChanges() && bad && !window.confirm(t('sync.confirmOut'))) return;
    await signOut();
  };
  return (
    <Card>
      <div className="flex flex-wrap items-start gap-4">
        <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${bad ? 'bg-bronze/15 text-bronze' : 'bg-ok/15 text-ok'}`}>
          {bad ? <CloudOff className="h-6 w-6" aria-hidden /> : <Cloud className="h-6 w-6" aria-hidden />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">{t('sync.title', { chamber })}</h2>
            <Badge tone={bad ? 'bronze' : 'ok'}>{t(`sync.${sync.status}`, undefined, LABEL[sync.status])}</Badge>
          </div>
          <p className="mt-1 text-sm text-ink-soft">
            {t('sync.signedIn')} <strong className="text-ink">{email}</strong> {t('sync.shared', { cases, clients })}
          </p>
          <p className={`mt-1 text-sm ${storageBytes >= WARN_BYTES ? 'text-danger' : 'text-ink-soft'}`} data-testid="storage-used">
            {t('sync.storage')} <strong className="text-ink">{formatBytes(storageBytes)}</strong> {t('sync.of', { total: formatBytes(PLAN_BYTES) })}
            {storageBytes >= WARN_BYTES && t('sync.full')}
          </p>
          {sync.status === 'offline' && <p className="mt-1 text-sm text-ink">{t('sync.offlineMsg')}</p>}
          {sync.status === 'error' && <p className="mt-1 text-sm text-danger">{sync.error}</p>}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href="/app/chamber/" className={btn.ghost}>
          <Users className="h-4 w-4" aria-hidden /> {t('sync.members')}
        </Link>
        {bad && (
          <button type="button" className={btn.ghost} onClick={() => window.dispatchEvent(new Event('online'))}>
            <RefreshCw className="h-4 w-4" aria-hidden /> {t('sync.retry')}
          </button>
        )}
        <button type="button" className={btn.ghost} onClick={() => void out()}>
          <LogOut className="h-4 w-4" aria-hidden /> {t('sync.signOut')}
        </button>
      </div>
    </Card>
  );
}

/** Not signed in, but this build has accounts: how to share with the chamber. */
export function CloudSignInCard() {
  const { t } = useLang();
  return (
    <Card>
      <CardTitle>
        <span className="inline-flex items-center gap-2">
          <Cloud className="h-5 w-5 text-bronze" aria-hidden /> {t('sync.cloud')}
        </span>
      </CardTitle>
      <p className="text-sm text-ink-soft">{t('sync.pitch')}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/signup/" className={btn.bronze}>
          <Users className="h-4 w-4" aria-hidden /> {t('sync.create')}
        </Link>
        <Link href="/login/" className={btn.ghost}>
          <LogIn className="h-4 w-4" aria-hidden /> {t('sync.login')}
        </Link>
      </div>
    </Card>
  );
}
