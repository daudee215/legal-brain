'use client';

import { HardDrive, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { myChambers } from '../../lib/cloud/chamber';
import { cloudEnabled, friendlyError, storedLogin } from '../../lib/cloud/client';
import { errorText } from '../ui/errorText';
import { forgetMovedCopy } from '../../lib/cloud/forgetOnSignOut';
import { dismissCaseNotes, dropUnsent, keepMovedCopy, keptUnsent, movedCopy, unsentText, type CaseNote } from '../../lib/cloud/sync';
import { formatDate } from '../../lib/dates';
import { downloadBlob } from '../../lib/files';
import { useLang } from '../../lib/i18n';
import { bringPrivate, privateAtRisk, privateLeftBehind, subscribePrivate, type LeftBehind } from '../../lib/privateData';
import { damagedSave, dropDamagedSave, getMode, subscribe } from '../../lib/store';
import { useCloud } from './CloudProvider';

const HIDE = 'lb.deviceBanner';
const HIDE_UNSENT = 'lb.deviceBanner.unsent';

/** Notices above every page: this practice is only in this browser, or something of this person's was left behind. */
export function DeviceBanner() {
  const { view } = useCloud();
  if (view === 'off')
    return (
      <>
        <DamagedNote />
        <NotSignedIn />
      </>
    );
  if (view !== 'on' && view !== 'choose') return null;
  return (
    <>
      <FullNote />
      <CaseNotes />
      <LeftBehindNotes />
      <OldCopyNote />
    </>
  );
}

const ROW = 'flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-bronze/25 bg-bronze/10 px-4 py-2 text-sm text-ink lg:px-8';
const ACT = 'min-h-9 font-medium text-bronze underline-offset-2 hover:underline disabled:opacity-50';

/** This device is full and the server cannot be reached: what was typed last is only on this page. */
function FullNote() {
  const { t } = useLang();
  const { sync } = useCloud();
  const mine = useSyncExternalStore(subscribePrivate, privateAtRisk, () => false);
  if (!(sync.status === 'offline' || sync.status === 'error') || !(sync.atRisk || mine)) return null;
  return (
    <div role="alert" className={`${ROW} font-medium text-danger`}>
      <p className="min-w-0 flex-1">{t('acct.full')}</p>
    </div>
  );
}

/** The practice saved in this browser could not be read. Nothing is written over it until the person has it or lets it go. */
function DamagedNote() {
  const { t } = useLang();
  const [bad, setBad] = useState<string | null>(null);
  useEffect(() => {
    const look = () => setBad(damagedSave());
    look();
    return subscribe(look);
  }, []);
  if (!bad) return null;
  return (
    <div role="alert" className={ROW}>
      <p className="min-w-0 flex-1">
        {t('acct.damaged')}{' '}
        <Link href="/app/settings/?tab=data" className="font-medium text-bronze underline-offset-2 hover:underline">
          {t('acct.damaged.restore')}
        </Link>
      </p>
      <button type="button" className={ACT} onClick={() => downloadBlob(new Blob([bad], { type: 'text/plain' }), 'wakeel-pro-damaged.txt')}>
        {t('acct.left.download')}
      </button>
      <button
        type="button"
        className={ACT}
        onClick={() => {
          if (!window.confirm(t('acct.damaged.sure'))) return;
          dropDamagedSave();
          setBad(null);
        }}
      >
        {t('acct.left.remove')}
      </button>
    </div>
  );
}

/** The cases this device had before the account are in the chamber now: offer to remove the old copy, which opens without logging in. */
function OldCopyNote() {
  const { t } = useLang();
  const { view, sync } = useCloud();
  const [ask, setAsk] = useState(false);
  const ready = view === 'on' && sync.status === 'saved';
  useEffect(() => {
    if (!ready) return;
    const old = movedCopy();
    setAsk(!!old?.files && !old.kept);
  }, [ready]);
  if (!ask || view !== 'on') return null;
  return (
    <div role="status" className={ROW}>
      <p className="min-w-0 flex-1">{t('acct.moved.ask')}</p>
      <RemoveOldCopy done={() => setAsk(false)} />
      <button
        type="button"
        className={ACT}
        onClick={() => {
          keepMovedCopy();
          setAsk(false);
        }}
      >
        {t('acct.moved.keep')}
      </button>
    </div>
  );
}
function RemoveOldCopy({ done }: { done: () => void }) {
  const { t } = useLang();
  return (
    <button
      type="button"
      className={ACT}
      onClick={() => {
        if (!window.confirm(t('acct.moved.sure'))) return;
        void forgetMovedCopy();
        done();
      }}
    >
      {t('acct.moved.remove')}
    </button>
  );
}

/** Cases where something this person did was undone, or that were given two different next dates: named, until they have read it. */
function CaseNotes() {
  const { t } = useLang();
  const { sync } = useCloud();
  const dates = (n: CaseNote) =>
    n.why === 'dates' && ` (${t(n.other ? 'acct.case.datesOne' : 'acct.case.datesNone', { kept: formatDate(n.kept), other: formatDate(n.other) })})`;
  return (['dates', 'gone', 'role'] as const).map((why) => {
    const notes = sync.cases.filter((n) => n.why === why);
    if (!notes.length) return null;
    return (
      <div key={why} role="alert" className={ROW}>
        <p className="min-w-0 flex-1">
          {t(`acct.case.${why}`)}{' '}
          {notes.map((n, i) => (
            <span key={n.id}>
              {i > 0 && ' · '}
              {why === 'gone' ? (
                <strong>{n.title}</strong>
              ) : (
                <Link href={`/app/case/?id=${n.id}`} className="font-medium text-bronze underline-offset-2 hover:underline">
                  {n.title}
                </Link>
              )}
              {dates(n)}
            </span>
          ))}
          {why !== 'dates' && <> {t(`acct.case.${why}Hint`)}</>}
        </p>
        <button type="button" className={ACT} onClick={() => dismissCaseNotes(why)}>
          {t('acct.case.seen')}
        </button>
      </div>
    );
  });
}

/**
 * After leaving a chamber or being removed from it: say so, and offer what is still this person's own there (their
 * private items, and edits that were never sent).
 */
function LeftBehindNotes() {
  const { t } = useLang();
  const { view, sync, removedFrom, seenRemoved } = useCloud();
  const [mine, setMine] = useState<LeftBehind[]>([]);
  const [unsent, setUnsent] = useState<ReturnType<typeof keptUnsent>>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const asked = useRef('');
  const here = view === 'on';
  const at = here ? (sync.status === 'saved' ? sync.chamberId : '') : 'none';
  useEffect(() => {
    if (!cloudEnabled || !at || asked.current === at) return;
    asked.current = at;
    void (async () => {
      const me = storedLogin()?.id;
      const chambers = (await myChambers()).map((c) => c.id);
      if (!me || (at !== 'none' && !chambers.includes(at))) return;
      setUnsent(keptUnsent(me).filter((u) => !chambers.includes(u.chamberId)));
      setMine(await privateLeftBehind(me, chambers));
    })().catch(() => {}); // offline or an older server: asked again the next time the app opens
  }, [at]);

  const bring = async (x: LeftBehind) => {
    setBusy(true);
    setErr('');
    try {
      await bringPrivate(x);
      setMine((all) => all.filter((y) => y !== x));
    } catch (e) {
      setErr(errorText(friendlyError(e), t));
    }
    setBusy(false);
  };
  const save = (name: string, text: string) => downloadBlob(new Blob([text], { type: 'application/json' }), name);
  const [row, act] = [ROW, ACT];
  return (
    <>
      {removedFrom && (
        <div role="status" className={row}>
          <p className="min-w-0 flex-1">{t('acct.removed', { name: removedFrom })}</p>
          <button type="button" className="rounded p-1 text-ink-soft hover:bg-bronze/10" onClick={seenRemoved} aria-label={t('device.hide')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {mine.map((x) => (
        <div key={x.chamberId} role="status" className={row}>
          <p className="min-w-0 flex-1">
            {t('acct.left.private', { n: x.items })} {!here && t('acct.left.next')} {err && <span className="text-danger">{err}</span>}
          </p>
          {here && (
            <button type="button" className={act} disabled={busy} onClick={() => void bring(x)}>
              {t('acct.left.bring')}
            </button>
          )}
          <button type="button" className={act} onClick={() => save('wakeel-pro-private.json', JSON.stringify(x.data, null, 2))}>
            {t('acct.left.download')}
          </button>
        </div>
      ))}
      {unsent.map((u) => (
        <div key={u.key} role="status" className={row}>
          <p className="min-w-0 flex-1">{t('acct.left.unsent', { name: u.chamber })}</p>
          <button type="button" className={act} onClick={() => save('wakeel-pro-unsent.json', unsentText(u.key))}>
            {t('acct.left.download')}
          </button>
          <button
            type="button"
            className={act}
            onClick={() => {
              if (!window.confirm(t('acct.left.removeSure'))) return;
              dropUnsent(u.key);
              setUnsent((all) => all.filter((y) => y !== u));
            }}
          >
            {t('acct.left.remove')}
          </button>
        </div>
      ))}
    </>
  );
}

/** Not signed in: the practice lives only in this browser. Say so, and offer an account. */
function NotSignedIn() {
  const { t } = useLang();
  const [hidden, setHidden] = useState(true);
  const [unsent, setUnsent] = useState(false);
  const [old, setOld] = useState<ReturnType<typeof movedCopy>>(null);
  const key = unsent ? HIDE_UNSENT : HIDE;
  useEffect(() => {
    const kept = keptUnsent().length > 0;
    setUnsent(kept);
    const look = () => setOld(getMode() === 'mine' ? movedCopy() : null);
    look();
    const off = subscribe(look); // changed here, it is the person's own practice again
    try {
      setHidden(window.sessionStorage.getItem(kept ? HIDE_UNSENT : HIDE) === 'off');
    } catch {
      setHidden(false);
    }
    return off;
  }, []);
  if (hidden) return null;
  const linkCls = 'font-medium text-bronze underline-offset-2 hover:underline';
  return (
    <div className="flex items-center gap-3 border-b border-bronze/25 bg-bronze/10 px-4 py-2 text-sm text-ink lg:px-8">
      <HardDrive className="h-4 w-4 shrink-0 text-bronze" aria-hidden />
      <p className="min-w-0 flex-1">
        {old && `${t('acct.moved.text')} `}
        {(unsent || !old) && `${t(unsent ? 'acct.unsentNote' : 'device.text')} `}
        <Link href="/signup/" className={linkCls}>
          {t('device.signup')}
        </Link>
        {' · '}
        <Link href="/login/" className={linkCls}>
          {t('device.login')}
        </Link>
      </p>
      {old?.files && <RemoveOldCopy done={() => setOld(null)} />}
      <button
        onClick={() => {
          setHidden(true);
          try {
            window.sessionStorage.setItem(key, 'off');
          } catch {
            /* ignore */
          }
        }}
        className="rounded p-1 text-ink-soft hover:bg-bronze/10"
        aria-label={t('device.hide')}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
