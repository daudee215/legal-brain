'use client';

import { AlertTriangle, Download, FileText, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { clearAllDocText } from '../../../lib/docText';
import { clearAllFiles } from '../../../lib/files';
import { useCloud } from '../../../components/shell/CloudProvider';
import { useRole } from '../../../components/shell/RoleProvider';
import { btn, Card, CardTitle, inputCls, PageHeader } from '../../../components/ui';
import { useToast } from '../../../components/ui/Toast';
import { PhoneReminders } from '../../../components/reminders/PhoneReminders';
import { canDelete, deleteMyAccount, deletionPlan, type DeletionStep } from '../../../lib/cloud/account';
import { friendlyError } from '../../../lib/cloud/client';
import { useLang } from '../../../lib/i18n';
import { exportBackup } from '../../../lib/store';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Forget everything this browser kept for Wakeel Pro (practice copy, files cache, sign-in). */
async function forgetThisDevice() {
  try {
    for (const k of Object.keys(window.localStorage)) if (k.startsWith('lb.')) window.localStorage.removeItem(k);
  } catch {
    /* storage unavailable */
  }
  // The files and their searchable text live in their own databases (lib/files.ts, lib/docText.ts).
  await Promise.all([clearAllFiles().catch(() => {}), clearAllDocText().catch(() => {})]);
}

function DeleteAccount() {
  const { t } = useLang();
  const { signOut } = useCloud();
  const [plan, setPlan] = useState<DeletionStep[] | null>(null);
  const [err, setErr] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    deletionPlan()
      .then(setPlan)
      .catch((e) => setErr(friendlyError(e)));
  }, []);

  const go = async () => {
    setErr('');
    setBusy(t('acct.delete.working'));
    try {
      await deleteMyAccount(setBusy);
      await signOut().catch(() => {});
      await forgetThisDevice();
      window.location.replace('/');
    } catch (e) {
      setErr(t('acct.delete.failed', { msg: friendlyError(e) }));
      setBusy('');
    }
  };

  if (!plan && !err) {
    return (
      <p className="flex items-center gap-2 text-sm text-ink-soft" role="status">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {t('acct.delete.loading')}
      </p>
    );
  }
  const ok = plan ? canDelete(plan) : false;
  return (
    <div className="space-y-4 text-sm">
      {plan && (
        <>
          <p>{t('acct.delete.intro')}</p>
          <ul className="space-y-2">
            {plan.map((s) => (
              <li key={s.chamberId} className={`flex items-start gap-2 rounded-lg px-3 py-2 ${s.action === 'blocked' ? 'bg-danger/10 text-danger' : 'bg-cream/70'}`}>
                {s.action === 'blocked' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" aria-hidden />}
                <span>{t(`acct.delete.step.${s.action}`, { name: s.chamberName, n: s.others })}</span>
              </li>
            ))}
          </ul>
          <p className="text-ink-soft">
            {t('acct.delete.backups')} {t('acct.delete.exportFirst')}
          </p>
        </>
      )}
      {ok && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1">
            <span className="mb-1 block font-medium">{t('acct.delete.type')}</span>
            <input className={inputCls} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" dir="ltr" disabled={!!busy} />
          </label>
          <button
            type="button"
            onClick={() => void go()}
            disabled={typed.trim() !== 'DELETE' || !!busy}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-danger px-4 py-2 text-sm font-medium text-ivory transition disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
            {busy || t('acct.delete.button')}
          </button>
        </div>
      )}
      {err && (
        <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-danger">
          {err}
        </p>
      )}
    </div>
  );
}

/** Your account: who you are, download the data, the terms, and deleting the account. Open to every role. */
export default function AccountPage() {
  const { t } = useLang();
  const { view, email } = useCloud();
  const { role, member } = useRole();
  const toast = useToast();
  const signedIn = view === 'on';
  const senior = role === 'senior';

  return (
    <div className="space-y-6">
      <PageHeader title={t('acct.title')} subtitle={t('acct.subtitle')} />

      {signedIn && (
        <Card>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <ShieldCheck className="h-5 w-5 text-bronze" aria-hidden />
            <span>
              {t('acct.who')} <strong dir="ltr">{email}</strong>
            </span>
            <span className="text-ink-soft">
              · {member.name} · {t('acct.role')}: {t(`role.${role}`, undefined, role)}
            </span>
          </div>
        </Card>
      )}

      <PhoneReminders />

      <Card>
        <CardTitle>{t('acct.export.title')}</CardTitle>
        <p className="mt-2 text-sm text-ink-soft">{t('acct.export.body')}</p>
        {senior ? (
          <button
            type="button"
            className={`${btn.ghost} mt-4`}
            onClick={() => {
              download(`wakeel-pro-${new Date().toISOString().slice(0, 10)}.json`, exportBackup());
              toast.show(t('acct.export.done'));
            }}
          >
            <Download className="h-4 w-4" aria-hidden /> {t('acct.export.button')}
          </button>
        ) : (
          <p className="mt-4 rounded-lg bg-cream/70 px-3 py-2 text-sm">{t('acct.export.seniorOnly')}</p>
        )}
      </Card>

      <Card>
        <CardTitle>{t('acct.legal.title')}</CardTitle>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/terms/" className={btn.ghost}>
            <FileText className="h-4 w-4" aria-hidden /> {t('acct.legal.terms')}
          </Link>
          <Link href="/privacy/" className={btn.ghost}>
            <FileText className="h-4 w-4" aria-hidden /> {t('acct.legal.privacy')}
          </Link>
        </div>
      </Card>

      <Card className="border-danger/30">
        <CardTitle>{t('acct.delete.title')}</CardTitle>
        <div className="mt-3">{signedIn ? <DeleteAccount /> : <p className="text-sm text-ink-soft">{t('acct.delete.device')}</p>}</div>
      </Card>
      {toast.node}
    </div>
  );
}
