'use client';

import { CloudOff, LogOut, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { acceptInvite, createChamber } from '../../lib/cloud/chamber';
import { friendlyError } from '../../lib/cloud/client';
import { bringSummary } from '../../lib/cloud/storage';
import { endCopy, movedCopy, unfinishedCopy, uploadLocal } from '../../lib/cloud/sync';
import { useLang } from '../../lib/i18n';
import { getDb, getMode } from '../../lib/store';
import { btn, inputCls } from '../ui';
import { errorText } from '../ui/errorText';
import { useCloud, useSignOut } from './CloudProvider';

/** Accepts a full invite link (…/join/?code=abc) or the bare code. */
export function inviteCode(input: string): string {
  const s = input.trim();
  const m = s.match(/[?&]code=([0-9a-f]+)/i);
  return (m ? m[1] : s).toLowerCase();
}

/** Signed in with no chamber open: pick one of theirs, or create one or join with an invite. */
export function ChamberSetup() {
  const { t } = useLang();
  const cloud = useCloud();
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [chamber, setChamber] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [bring, setBring] = useState(false);
  const [hasMine, setHasMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [progress, setProgress] = useState('');
  const leave = useSignOut(setErr);
  /** A chamber already created for this device's cases, which the copy did not reach. */
  const [half, setHalf] = useState<string | null>(null);
  useEffect(() => {
    const mine = getMode() === 'mine';
    setHasMine(mine);
    // Cases already moved into an account may be someone else's by now: then only if the person asks for it.
    setBring(mine && !movedCopy());
    if (mine) setHalf(unfinishedCopy());
  }, []);

  const copy = async (id: string) => {
    const files = await uploadLocal(id, { onFileProgress: (p) => p.total && setProgress(`Uploading files: ${Math.min(p.done + 1, p.total)} of ${p.total}…`) });
    if (files.total) {
      setProgress(bringSummary(files));
      await new Promise((r) => setTimeout(r, files.uploaded === files.total ? 1200 : 4000));
    }
  };
  const open = async (id: string, first?: () => Promise<void> | void) => {
    setBusy(true);
    setErr('');
    try {
      await first?.();
      await cloud.openChamber(id);
    } catch (x) {
      setErr(errorText(friendlyError(x), t));
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      let id: string;
      if (tab === 'create') {
        id = await createChamber(chamber, name);
        if (bring && hasMine) await copy(id);
      } else id = await acceptInvite(inviteCode(code), name);
      await cloud.openChamber(id);
    } catch (x) {
      setErr(errorText(friendlyError(x), t));
      if (hasMine) setHalf(unfinishedCopy());
      setBusy(false);
    }
  };

  const problem = err && (
    <p role="alert" className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
      {err}
    </p>
  );
  const working = busy && progress && (
    <p role="status" className="rounded-lg bg-cream/70 px-3 py-2 text-sm text-ink">
      {progress}
    </p>
  );
  const signOut = (
    <button type="button" onClick={() => void leave()} className="mt-4 inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
      <LogOut className="h-4 w-4" aria-hidden /> {t('account.signOut')}
    </button>
  );

  if (half) {
    return (
      <div className="mx-auto mt-6 max-w-lg space-y-4 rounded-2xl border border-line bg-paper p-6 shadow-xl shadow-bronze/5">
        <h1 className="font-serif text-2xl font-bold">{t('setup.title')}</h1>
        <p className="text-sm">{t('acct.copy.body', { name: cloud.chambers.find((c) => c.id === half)?.name ?? chamber })}</p>
        {problem}
        {working}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} className={btn.primary} onClick={() => void open(half, () => copy(half))}>
            {busy ? t('setup.working') : t('acct.copy.retry')}
          </button>
          <button type="button" disabled={busy} className={btn.ghost} onClick={() => void open(half, endCopy)}>
            {t('acct.copy.skip')}
          </button>
        </div>
        {signOut}
      </div>
    );
  }

  const several = cloud.chambers.length > 0;
  return (
    <div className="mx-auto mt-6 max-w-lg rounded-2xl border border-line bg-paper p-6 shadow-xl shadow-bronze/5">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-bronze/15 text-bronze">
          <Users className="h-5 w-5" aria-hidden />
        </span>
        <div>
          <h1 className="font-serif text-2xl font-bold">{t(several ? 'acct.pick.title' : 'setup.title')}</h1>
          <p className="text-sm text-ink-soft">{t(several ? 'acct.pick.body' : 'setup.subtitle', { email: cloud.email })}</p>
        </div>
      </div>
      {several && (
        <>
          <ul className="mt-5 space-y-2">
            {cloud.chambers.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void open(c.id)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-line px-4 py-2.5 text-start text-sm hover:border-bronze/50 hover:bg-cream/70"
                >
                  <span className="min-w-0 truncate font-medium">{c.name}</span>
                  <span className="shrink-0 text-ink-soft">{t(`role.${c.role}`)}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm font-medium">{t('acct.pick.other')}</p>
        </>
      )}
      <div className="mt-5 flex gap-2" role="group">
        {(['create', 'join'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setTab(m)}
            aria-pressed={tab === m}
            className={`flex-1 rounded-lg px-3 py-2 text-sm ${tab === m ? 'bg-night text-ivory' : 'bg-cream text-ink hover:bg-line/50'}`}
          >
            {t(m === 'create' ? 'setup.create' : 'setup.join')}
          </button>
        ))}
      </div>
      <form className="mt-4 space-y-3" onSubmit={submit}>
        {tab === 'create' ? (
          <label className="block text-sm">
            <span className="mb-1 block font-medium">{t('setup.chamberName')}</span>
            <input className={inputCls} required maxLength={120} value={chamber} onChange={(e) => setChamber(e.target.value)} placeholder="e.g. Ahmed & Associates" />
          </label>
        ) : (
          <label className="block text-sm">
            <span className="mb-1 block font-medium">{t('setup.invite')}</span>
            <input className={inputCls} required value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
        )}
        <label className="block text-sm">
          <span className="mb-1 block font-medium">{t('setup.myName')}</span>
          <input className={inputCls} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        {tab === 'create' && hasMine && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 accent-bronze" checked={bring} onChange={(e) => setBring(e.target.checked)} />
            <span>
              {t('setup.bring')}
              <span className="block text-xs text-ink-soft">
                {t('acct.bring.count', { n: getDb().cases.length })} {movedCopy() && t('acct.bring.moved')}
              </span>
            </span>
          </label>
        )}
        {problem}
        {working}
        <button type="submit" disabled={busy} className={`${btn.primary} w-full py-2.5`}>
          {busy ? t('setup.working') : t(tab === 'create' ? 'setup.createBtn' : 'setup.joinBtn')}
        </button>
      </form>
      {signOut}
    </div>
  );
}

/** Signed in, nothing cached on this device and the server can't be reached. */
export function Unreachable() {
  const { t } = useLang();
  const cloud = useCloud();
  const [err, setErr] = useState('');
  const leave = useSignOut(setErr);
  return (
    <div className="mx-auto mt-10 max-w-md rounded-2xl border border-line bg-paper p-8 text-center">
      <CloudOff className="mx-auto mb-3 h-8 w-8 text-bronze" aria-hidden />
      <h1 className="text-xl font-semibold">{t('cloud.unreachableTitle')}</h1>
      <p className="mt-2 text-ink-soft">{t('cloud.unreachableBody')}</p>
      {cloud.sync.error && cloud.sync.status === 'error' && <p className="mt-2 text-sm text-danger">{errorText(cloud.sync.error, t)}</p>}
      {err && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {err}
        </p>
      )}
      <div className="mt-5 flex justify-center gap-2">
        <button type="button" className={btn.primary} onClick={() => window.location.reload()}>
          {t('cloud.retry')}
        </button>
        <button type="button" className={btn.ghost} onClick={() => void leave()}>
          {t('account.signOut')}
        </button>
      </div>
    </div>
  );
}
