'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { applyChamberSettings, settingsKey, settingsOf } from '../../lib/chamberSettings';
import { listMembers } from '../../lib/repo';
import { getDb, subscribe } from '../../lib/store';
import { planOf, type Plan } from '../../lib/plans';
import type { Member, Role } from '../../types';
import { useCloud } from './CloudProvider';

const KEY = 'lb.role';

interface RoleCtx {
  role: Role;
  setRole: (r: Role) => void;
  /** The chamber member shown for the current role (in a cloud chamber: the signed-in member). */
  member: Member;
  /** True once the saved role and chamber members are loaded. */
  ready: boolean;
  /** Signed in to a shared chamber: the role is the real one and can't be previewed. */
  cloud: boolean;
  /** Solo, Chamber or Firm. A practice on this device (not signed in) is a chamber. */
  plan: Plan;
  /** The practice's name ('' until loaded, so the server and first client render agree). */
  chamberName: string;
}

const Ctx = createContext<RoleCtx | null>(null);

export function RoleProvider({ children, initialRole = 'senior' }: { children: React.ReactNode; initialRole?: Role }) {
  const [role, setRoleState] = useState<Role>(initialRole);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [chamberName, setChamberName] = useState('');
  const { view } = useCloud();
  const cloud = view === 'on';
  const [me, setMe] = useState<Member | null>(null);
  const [plan, setPlan] = useState<Plan>('chamber');
  // Bumped when the senior changes colours or access rights, so every `can()` check re-runs.
  const [settingsV, setSettingsV] = useState(0);
  const lastSettings = useRef('');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(KEY);
      if (saved === 'senior' || saved === 'junior' || saved === 'clerk') setRoleState(saved);
    } catch {
      /* storage unavailable — keep default */
    }
    let alive = true;
    const load = () => {
      const s = settingsOf(getDb());
      const myId = getDb().me?.id;
      const key = settingsKey(s, myId);
      if (key !== lastSettings.current) {
        lastSettings.current = key;
        applyChamberSettings(s, myId);
        setSettingsV((v) => v + 1);
      }
      setChamberName(getDb().chamber.name);
      return listMembers().then((m) => {
        if (alive) setMembers(m);
      });
    };
    void load();
    const off = subscribe(() => void load());
    return () => {
      alive = false;
      off();
      // Leaving the app: the website goes back to its own colours.
      lastSettings.current = '';
      applyChamberSettings(undefined);
    };
  }, []);

  // In a cloud chamber, follow the signed-in member (their role can change while the app is open).
  useEffect(() => {
    if (!cloud) {
      setMe(null);
      setPlan('chamber');
      return;
    }
    const read = () => {
      setMe(getDb().me);
      setPlan(planOf(getDb().chamber));
    };
    read();
    return subscribe(read);
  }, [cloud]);

  const setRole = useCallback((r: Role) => {
    setRoleState(r);
    try {
      window.localStorage.setItem(KEY, r);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo<RoleCtx>(() => {
    if (cloud && me) return { role: me.role, setRole: () => {}, member: me, ready: true, cloud: true, plan, chamberName };
    const member = members?.find((m) => m.role === role) ?? { id: '', name: '', email: '', role };
    return { role, setRole, member, ready: members !== null && view !== 'loading' && !(cloud && !me), cloud: false, plan: 'chamber', chamberName };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, setRole, members, cloud, me, view, settingsV, plan, chamberName]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRole(): RoleCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useRole must be used inside <RoleProvider>');
  return v;
}
