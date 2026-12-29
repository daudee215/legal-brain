/**
 * TEST HOOK for the Playwright suite only: a pretend chamber server kept in this browser's localStorage.
 *
 * Chamber-only screens (sharing switches, private items, My/Chamber schedule) need a signed-in chamber, which
 * the static test build cannot reach. Playwright sets `window.__lbE2ECloud` from an init script before the app
 * loads; CloudProvider then runs the normal sync engine against these fakes instead of Supabase.
 * Nothing in the app sets that value, and it only ever changes what this one browser shows itself — it reads
 * and writes no server, so it cannot reach anyone's data.
 */
import type { Plan } from '../plans';
import type { PrivateBackend, PrivateRow } from '../privateData';
import type { Backend, DocRow, Kind, MemberRow } from './sync';

export interface E2ECloud {
  userId: string;
  email: string;
  chamber: { id: string; name: string; plan?: Plan };
  members: MemberRow[];
  /** Pretend this person is a Wakeel Pro app admin (only the drafting "Publish to all users" uses it). */
  admin?: boolean;
}

export function e2eCloud(): E2ECloud | null {
  if (typeof window === 'undefined') return null;
  const v = (window as unknown as { __lbE2ECloud?: E2ECloud }).__lbE2ECloud;
  return v && typeof v.userId === 'string' && v.chamber?.id ? v : null;
}

const docKey = (chamberId: string, kind: Kind) => `lb.e2e.server.${chamberId}.${kind}`;
const privKey = (userId: string, chamberId: string) => `lb.e2e.server.private.${userId}.${chamberId}`;

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
const write = (key: string, v: unknown) => window.localStorage.setItem(key, JSON.stringify(v));

export function e2eBackend(cfg: E2ECloud): Backend {
  return {
    async userId() {
      return cfg.userId;
    },
    async loadChamber(id) {
      return id === cfg.chamber.id ? cfg.chamber : null;
    },
    async loadMembers() {
      return cfg.members;
    },
    async loadDoc(id, kind) {
      const me = cfg.members.find((m) => m.user_id === cfg.userId);
      if (kind === 'billing' && me?.role !== 'senior') return null;
      return read<DocRow>(docKey(id, kind)) ?? { data: {}, version: 1 };
    },
    async saveDoc(id, kind, data, expected) {
      const cur = read<DocRow>(docKey(id, kind)) ?? { data: {}, version: 1 };
      if (cur.version !== expected) return -1;
      write(docKey(id, kind), { data, version: expected + 1 });
      return expected + 1;
    },
    listen() {
      return () => {};
    },
  };
}

export function e2ePrivateBackend(): PrivateBackend {
  return {
    async load(userId, chamberId) {
      return read<PrivateRow>(privKey(userId, chamberId));
    },
    async save(userId, chamberId, row, seen) {
      if ((read<PrivateRow>(privKey(userId, chamberId))?.savedAt ?? null) !== seen) return 'clash';
      write(privKey(userId, chamberId), row);
    },
  };
}
