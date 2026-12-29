'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { chooseChamber, chosenBySomeoneElse, chosenChamber, currentUser, myChambers, sendWaiting, signOut as cloudSignOut, stopRemindersHere, type MyChamber } from '../../lib/cloud/chamber';
import { AUTH_KEY, cloudEnabled, friendlyError, storedLogin, supabase } from '../../lib/cloud/client';
import { errorText } from '../ui/errorText';
import { needsMfa } from '../../lib/cloud/mfa';
import { e2eBackend, e2eCloud, e2ePrivateBackend } from '../../lib/cloud/e2eCloud';
import { watchPendingUploads } from '../../lib/cloud/storage';
import { getSyncStatus, refreshSync, setBackend, startSync, stopSync, subscribeSync, SYNC_OFF, unfinishedCopy, type SyncState } from '../../lib/cloud/sync';
import { useLang } from '../../lib/i18n';
import { setPrivateBackend } from '../../lib/privateData';
import { resetPersonal } from '../../lib/personal';
import { getDb, getMode, subscribe } from '../../lib/store';

/**
 * - off:         not signed in (or cloud not configured) — the app runs on this device's own practice
 * - loading:     signed in, waiting for the chamber's first copy
 * - choose:      signed in, and no chamber is open: pick one of theirs, or create or join one
 * - unreachable: signed in, no copy on this device yet and the server can't be reached
 * - on:          showing the chamber's shared copy
 * - mfa:         signed in with a password, but two-step sign-in is on and the code has not been entered yet
 */
export type CloudView = 'off' | 'loading' | 'mfa' | 'choose' | 'unreachable' | 'on';

interface CloudCtx {
  enabled: boolean;
  view: CloudView;
  email: string;
  sync: SyncState;
  /** Re-check session and chamber (after joining/creating a chamber, or retrying). */
  restart: () => void;
  /** Signs out of this browser; `everywhere` ends the person's logins on their other devices too. */
  signOut: (opts?: { everywhere?: boolean }) => Promise<void>;
  /** The person's chambers, as last asked for (filled when there is something to pick). */
  chambers: MyChamber[];
  /** Go to the screen where they pick one of their chambers. Throws when the list cannot be fetched (stay where you are). */
  switchChamber: () => Promise<void>;
  openChamber: (id: string) => Promise<void>;
  /** Name of a chamber this person was just removed from, until they have seen the note. */
  removedFrom: string;
  seenRemoved: () => void;
}

const OFF: CloudCtx = {
  enabled: false,
  view: 'off',
  email: '',
  sync: SYNC_OFF,
  restart: () => {},
  signOut: async () => {},
  chambers: [],
  switchChamber: async () => {},
  openChamber: async () => {},
  removedFrom: '',
  seenRemoved: () => {},
};

const Ctx = createContext<CloudCtx | null>(null);

type Phase = 'off' | 'starting' | 'mfa' | 'choose' | 'unreachable' | 'syncing';

export function CloudProvider({ children }: { children: React.ReactNode }) {
  const [phase, setPhaseState] = useState<Phase>(cloudEnabled ? 'starting' : 'off');
  const phaseNow = useRef(phase);
  const setPhase = useCallback((p: Phase) => {
    phaseNow.current = p;
    setPhaseState(p);
  }, []);
  const [chambers, setChambers] = useState<MyChamber[]>([]);
  const [removedFrom, setRemovedFrom] = useState('');
  const [email, setEmail] = useState('');
  const [sync, setSync] = useState<SyncState>(getSyncStatus());
  const [mode, setMode] = useState(() => (typeof window === 'undefined' ? 'new' : getMode()));
  const run = useRef(0);
  /** Signing out right now: events it causes must not start anything again. */
  const leaving = useRef(false);

  const boot = useCallback(async () => {
    // Playwright only (lib/cloud/e2eCloud.ts): a pretend chamber kept in this browser.
    const fake = e2eCloud();
    if (fake) {
      setBackend(e2eBackend(fake));
      setPrivateBackend(e2ePrivateBackend());
      setEmail(fake.email);
      setPhase('syncing');
      void startSync(fake.chamber.id, { userId: fake.userId });
      return;
    }
    if (!cloudEnabled) return setPhase('off');
    if (leaving.current) return;
    const me = ++run.current;
    // The login kept in this browser comes first: an expired one can't be renewed without signal, and asking takes
    // half a minute, while this person's saved copy can open at once. Sync finds out whether the server still accepts it.
    const u = storedLogin() ?? (await currentUser().catch(() => null));
    if (me !== run.current) return;
    if (!u) {
      stopSync(); // also when it was not running: a copy left by a login that ended by itself is closed, unsent work kept
      setEmail('');
      return setPhase('off');
    }
    setEmail(u.email);
    // Two-step sign-in is on but this session has not passed the code yet: stop here, before any chamber data.
    const mfa = await needsMfa().catch(() => false);
    if (me !== run.current) return;
    if (mfa) {
      if (getSyncStatus().status !== 'off') stopSync();
      return setPhase('mfa');
    }
    if (chosenBySomeoneElse()) void stopRemindersHere().catch(() => {}); // those are about the other person's cases
    let id = chosenChamber();
    if (!id) {
      let mine: MyChamber[];
      try {
        mine = await myChambers();
      } catch {
        // Not knowing is not the same as having none: never offer "create a chamber" for that.
        if (me === run.current) setPhase('unreachable');
        return;
      }
      if (me !== run.current) return;
      setChambers(mine);
      // One chamber: open it. Several: ask which. A new one that this device's cases never reached: finish that first.
      if (mine.length === 1 && !(unfinishedCopy() && getMode() === 'mine')) {
        id = mine[0].id;
        chooseChamber(id);
      }
    }
    if (!id) {
      if (getSyncStatus().status !== 'off') stopSync();
      return setPhase('choose');
    }
    setPhase('syncing');
    void startSync(id, { userId: u.id });
  }, [setPhase]);

  useEffect(() => {
    setMode(getMode());
    const offStore = subscribe(() => setMode(getMode()));
    const offSync = subscribeSync(() => setSync(getSyncStatus()));
    if (!cloudEnabled || e2eCloud()) {
      if (e2eCloud()) void boot();
      return () => {
        offStore();
        offSync();
      };
    }
    void boot();
    // The connection is back and the login was renewed: carry on where it stopped.
    const back = () => {
      if (phaseNow.current === 'off' || phaseNow.current === 'unreachable') void boot();
      else if (getSyncStatus().status === 'offline' || getSyncStatus().status === 'error') void refreshSync();
    };
    const online = () => phaseNow.current === 'unreachable' && void boot();
    // Signed out in another tab.
    const elsewhere = (e: StorageEvent) => (e.key === AUTH_KEY || e.key === null) && !storedLogin() && void boot();
    const { data } = supabase().auth.onAuthStateChange((event) => {
      // Don't call Supabase inside this callback (it holds the auth lock) — defer.
      // SIGNED_IN also comes each time the tab is shown again: that must not close the screen where a chamber is being picked.
      if (event === 'SIGNED_OUT' || (event === 'SIGNED_IN' && !(phaseNow.current === 'choose' && chosenChamber()))) setTimeout(() => void boot(), 0);
      if (event === 'TOKEN_REFRESHED') setTimeout(back, 0);
    });
    window.addEventListener('online', online);
    window.addEventListener('storage', elsewhere);
    return () => {
      offStore();
      offSync();
      data.subscription.unsubscribe();
      window.removeEventListener('online', online);
      window.removeEventListener('storage', elsewhere);
    };
  }, [boot]);

  // Removed from the chamber by a senior (or the chamber is gone): forget it and look again.
  useEffect(() => {
    if (sync.removed) {
      setRemovedFrom(getMode() === 'cloud' ? getDb().chamber.name : '');
      stopSync();
      chooseChamber(null);
      void boot();
    }
  }, [sync.removed, boot]);

  // Showing a chamber: send any files that did not upload earlier (now, and whenever we come back online).
  const showing = phase === 'syncing' && mode === 'cloud';
  useEffect(() => (showing ? watchPendingUploads() : undefined), [showing]);

  const signOut = useCallback(
    async (opts?: { everywhere?: boolean }) => {
      run.current++;
      leaving.current = true;
      try {
        await cloudSignOut(opts);
      } catch (e) {
        leaving.current = false;
        void boot(); // still signed in: open the chamber again
        throw e;
      }
      leaving.current = false;
      resetPersonal();
      setRemovedFrom('');
      setEmail('');
      setPhase('off');
    },
    [boot, setPhase],
  );

  const switchChamber = useCallback(async () => {
    setChambers(await myChambers());
    setPhase('choose');
  }, [setPhase]);
  const openChamber = useCallback(
    async (id: string) => {
      // Whatever is still not sent after this is put aside, and sent when that chamber is opened again.
      if (id !== getSyncStatus().chamberId) await sendWaiting();
      chooseChamber(id);
      await boot();
    },
    [boot],
  );
  const seenRemoved = useCallback(() => setRemovedFrom(''), []);

  const value = useMemo<CloudCtx>(() => {
    let view: CloudView = 'off';
    if (phase === 'starting') view = 'loading';
    else if (phase === 'mfa') view = 'mfa';
    else if (phase === 'choose') view = 'choose';
    else if (phase === 'unreachable') view = 'unreachable';
    else if (phase === 'syncing') {
      if (mode === 'cloud') view = 'on';
      else view = sync.status === 'offline' || sync.status === 'error' ? 'unreachable' : 'loading';
    }
    return { enabled: cloudEnabled, view, email, sync, restart: () => void boot(), signOut, chambers, switchChamber, openChamber, removedFrom, seenRemoved };
  }, [phase, mode, sync, email, boot, signOut, chambers, switchChamber, openChamber, removedFrom, seenRemoved]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/**
 * What every Sign out button does: send what is still waiting, and when something has to stay on this device, say so
 * and let the person decide. `onError` gets the message when they could not be signed out.
 */
export function useSignOut(onError?: (message: string) => void) {
  const { signOut } = useCloud();
  const { t } = useLang();
  return async (opts?: { everywhere?: boolean }) => {
    try {
      if (!(await sendWaiting()) && !window.confirm(t('acct.unsentOut'))) return;
      await signOut(opts);
    } catch (e) {
      onError?.(errorText(friendlyError(e), t));
    }
  };
}

/** Cloud state. Outside a provider (unit tests, marketing pages) cloud is off. */
export function useCloud(): CloudCtx {
  return useContext(Ctx) ?? OFF;
}
