'use client';

import { AlertTriangle, Download, FileText, Loader2, LogOut, ShieldCheck, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useCloud, useSignOut } from '../../../components/shell/CloudProvider';
import { useRole } from '../../../components/shell/RoleProvider';
import { btn, Card, CardTitle, inputCls, PageHeader } from '../../../components/ui';
import { useToast } from '../../../components/ui/Toast';
import { PhoneReminders } from '../../../components/reminders/PhoneReminders';
import { canDelete, deleteMyAccount, deletionPlan, type DeletionStep } from '../../../lib/cloud/account';
import { friendlyError, storedLogin } from '../../../lib/cloud/client';
import { errorText } from '../../../components/ui/errorText';
import { forgetAccount } from '../../../lib/cloud/forgetOnSignOut';
import { useLang } from '../../../lib/i18n';
import { devicePractice, exportBackup } from '../../../lib/store';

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

/** Something of the person's own in the practice saved only in this browser (it is not part of the account). */
function ownPractice(): { cases: number } | null {
  const db = devicePractice();
  if (db === undefined) return null;
  if (db === null) return { cases: 0 }; // there, but unreadable
  const any = [db.cases, db.clients, db.diary, db.docs, db.tasks, db.books, db.fees, db.expenses, db.deadlines, db.precedents].some((x) => x.length);
  return any ? { cases: db.cases.length } : null;
}

function DeleteAccount() {
  const { t } = useLang();
  const { signOut } = useCloud();
  const [plan, setPlan] = useState<DeletionStep[] | null>(null);
  const [err, setErr] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState('');
  const [own] = useState(ownPractice);
  const [ownToo, setOwnToo] = useState(false);

  useEffect(() => {
    deletionPlan()
      .then(setPlan)
      .catch((e) => setErr(errorText(friendlyError(e), t)));
  }, [t]);

  const go = async () => {
    setErr('');
    setBusy(t('acct.delete.working'));
    const me = storedLogin()?.id;
    try {
      await deleteMyAccount(setBusy);
      await signOut().catch(() => {});
      if (me) await forgetAccount(me, !own || ownToo);
      window.location.replace('/');
    } catch (e) {
      setErr(t('acct.delete.failed', { msg: errorText(friendlyError(e), t) }));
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
            <li className="flex items-start gap-2 rounded-lg bg-cream/70 px-3 py-2">
              <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" aria-hidden />
              <span>{t('acct.delete.private')}</span>
            </li>
            {own && (
              <li className="rounded-lg bg-cream/70 px-3 py-2">
                <p>{t('acct.delete.own', { n: own.cases })}</p>
                <label className="mt-2 flex items-center gap-2">
                  <input type="checkbox" className="h-4 w-4 accent-bronze" checked={ownToo} onChange={(e) => setOwnToo(e.target.checked)} disabled={!!busy} />
                  {t('acct.delete.ownToo')}
                </label>
              </li>
            )}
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
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-danger px-4 py-2 text-sm font-medium text-ivory dark:text-paper transition disabled:opacity-50"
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
  /** Signed in with no chamber open: they can still delete their account here. */
  const noChamber = view === 'choose';
  const signedIn = view === 'on' || noChamber;
  const senior = role === 'senior';
  const signOut = useSignOut(toast.fail);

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
            {!noChamber && (
              <span className="text-ink-soft">
                · {member.name} · {t('acct.role')}: {t(`role.${role}`, undefined, role)}
              </span>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4 text-sm">
            <p className="min-w-0 flex-1 text-ink-soft">{t('acct.everywhereHint')}</p>
            <button type="button" className={btn.ghost} onClick={() => void signOut({ everywhere: true })}>
              <LogOut className="h-4 w-4" aria-hidden /> {t('acct.everywhere')}
            </button>
          </div>
        </Card>
      )}

      {!noChamber && <PhoneReminders />}

      <Card>
        <CardTitle>{t('acct.export.title')}</CardTitle>
        <p className="mt-2 text-sm text-ink-soft">{t('acct.export.body')}</p>
        {noChamber ? (
          <p className="mt-4 rounded-lg bg-cream/70 px-3 py-2 text-sm">{t('acct.export.openFirst')}</p>
        ) : senior ? (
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
