/**
 * Supabase connection. The URL and the anon (public) key are baked in at build time from
 * NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY. The anon key is public by design:
 * row-level security in supabase/schema.sql is what protects the data.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const cloudEnabled = Boolean(URL && KEY);
/** Project URL and public key, for the few calls made without the client (upload progress needs XHR). */
export const supabaseUrl = URL;
export const supabaseKey = KEY;

/** Where supabase-js keeps the login in this browser. */
export const AUTH_KEY = 'lb.auth';
/** The login last signed out in this browser (its id inside the access token, not a secret). */
const ENDED_KEY = 'lb.auth.ended';

/**
 * Browser storage for the login. A renewal still waiting for signal when the person signs out would otherwise
 * finish later and quietly sign them in again: a renewed login that was ended here is not written back.
 */
const loginStorage = {
  getItem: (k: string) => window.localStorage.getItem(k),
  setItem: (k: string, v: string) => {
    if (k === AUTH_KEY) {
      const id = claim((JSON.parse(v) as { access_token?: string }).access_token ?? '', 'session_id');
      if (id && id === window.localStorage.getItem(ENDED_KEY)) return;
    }
    window.localStorage.setItem(k, v);
  },
  removeItem: (k: string) => window.localStorage.removeItem(k),
};

/** False when this browser blocks storage (supabase-js then keeps the login in memory by itself). */
function storageWorks(): boolean {
  try {
    window.localStorage.getItem(AUTH_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * A phone can show signal and pass no data. A request that never answers would hold up everything after it, so one
 * that brings nothing for this long ends like a lost connection. The assistant's answers (functions) may take longer.
 */
const quietLimit = (url: string) => (/\/(rest|auth)\/v1\//.test(url) ? 25_000 : /\/storage\/v1\//.test(url) ? 60_000 : 0);
const fetchInTime: typeof fetch = async (input, init) => {
  const limit = quietLimit(input instanceof Request ? input.url : String(input));
  if (!limit) return fetch(input, init);
  const stop = new AbortController();
  init?.signal?.addEventListener('abort', () => stop.abort(init.signal?.reason));
  let timer: ReturnType<typeof setTimeout> | undefined;
  let tooLate: (e: Error) => void = () => {};
  const late = new Promise<never>((_, reject) => (tooLate = reject));
  const wait = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      tooLate(new TypeError('Failed to fetch (timeout)'));
      stop.abort();
    }, ms);
  };
  try {
    wait(limit + (typeof init?.body === 'string' ? init.body.length / 10 : 0)); // a large save on a slow line needs time to go up
    const res = await Promise.race([fetch(input, { ...init, signal: stop.signal }), late]);
    if (!res.body) return res;
    const parts: Uint8Array[] = [];
    for (const reader = res.body.getReader(); ; ) {
      wait(limit);
      const { done, value } = await Promise.race([reader.read(), late]);
      if (done) break;
      parts.push(value);
    }
    const body = new ReadableStream({
      start(c) {
        parts.forEach((p) => c.enqueue(p));
        c.close();
      },
    });
    // An answer with nothing in it (204: a delete, an update, a sign-out) may come with an empty body, but cannot be made with one.
    return new Response(parts.length ? body : null, { status: res.status, statusText: res.statusText, headers: res.headers });
  } finally {
    clearTimeout(timer);
  }
};

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient {
  if (!cloudEnabled) throw new Error('Cloud sync is not configured');
  if (!client)
    client = createClient(URL, KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY, ...(storageWorks() ? { storage: loginStorage } : {}) },
      global: { fetch: fetchInTime },
    });
  return client;
}

/** The server could not be reached (also: the login could not be renewed). Never a reason to say "refused" or "signed out". */
export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if ((e as { name?: string })?.name === 'AuthRetryableFetchError') return true;
  const m = String((e as { message?: string })?.message ?? e);
  return /Failed to fetch|NetworkError|network|Load failed|fetch failed|timeout|ECONN|ENOTFOUND/i.test(m);
}
/** Something the person is told about and that is no fault of the app: the operator need not hear of it. */
export const expected = (message: string) => Object.assign(new Error(message), { expected: true });
/** Tell the operator about an error that was caught, unless it is an ordinary one: no connection, a login that ran out, or someone who was removed. */
export function reportCaught(e: unknown) {
  if (isNetworkError(e) || (e as { expected?: boolean })?.expected || /\bjwt\b|"exp" claim|not a member/i.test(String((e as { message?: string })?.message))) return;
  void import('../errorReport').then((m) => m.reportError(e)).catch(() => {});
}

export interface StoredLogin {
  id: string;
  email: string;
  name: string;
  /** The access token has run out (it lasts about an hour): the login must be renewed online before the server accepts it. */
  expired: boolean;
  /** Signed in with a password only, on an account that has two-step sign-in on: the code is still owed. */
  needsCode: boolean;
}

/** What an access token says about itself (never trusted for anything the server decides). */
function claim(token: string, name: 'aal' | 'session_id'): string | null {
  try {
    const body = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const v = (JSON.parse(atob(body + '='.repeat((4 - (body.length % 4)) % 4))) as Record<string, unknown>)[name];
    return typeof v === 'string' ? v : null;
  } catch {
    return null;
  }
}

/**
 * The login kept in this browser, read without the network. supabase-js answers "no session" both when nobody is
 * signed in and when an expired login could not be renewed (no signal); the login is still here only in the second case.
 */
export function storedLogin(): StoredLogin | null {
  try {
    const x = JSON.parse(window.localStorage.getItem(AUTH_KEY) ?? 'null') as {
      access_token?: string;
      refresh_token?: string;
      expires_at?: number;
      user?: { id?: string; email?: string; user_metadata?: { name?: unknown }; factors?: { status?: string }[] };
    } | null;
    if (!x?.access_token || !x.refresh_token || !x.user?.id) return null;
    return {
      id: x.user.id,
      email: x.user.email ?? '',
      name: String(x.user.user_metadata?.name ?? ''),
      expired: !!x.expires_at && x.expires_at * 1000 <= Date.now(),
      needsCode: claim(x.access_token, 'aal') === 'aal1' && !!x.user.factors?.some((f) => f.status === 'verified'),
    };
  } catch {
    return null;
  }
}

/** Take the login out of this browser without asking the server. */
export function dropStoredLogin() {
  try {
    const raw = window.localStorage.getItem(AUTH_KEY);
    const id = raw && claim((JSON.parse(raw) as { access_token?: string }).access_token ?? '', 'session_id');
    if (id) window.localStorage.setItem(ENDED_KEY, id);
  } catch {
    /* storage full or unreadable: removing it below is what matters */
  }
  try {
    window.localStorage.removeItem(AUTH_KEY);
  } catch {
    /* storage unavailable: nothing was kept */
  }
}

/**
 * The signed-in person's id from a login the server accepts right now, or null when nobody is signed in.
 * Throws when the login is still here but could not be renewed: that is "offline", never "signed out".
 */
export async function liveUserId(): Promise<string | null> {
  if (navigator.onLine === false && storedLogin()?.expired) throw new TypeError('Failed to fetch'); // the library would try for half a minute
  const { data, error } = await supabase().auth.getSession();
  if (data.session) return data.session.user.id;
  if (storedLogin()) throw error ?? new TypeError('Failed to fetch');
  return null;
}

/** Turn Supabase/Postgres errors into sentences a lawyer can act on. */
export function friendlyError(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e);
  if (/Invalid login credentials/i.test(m)) return 'Wrong email or password.';
  if (/User already registered/i.test(m)) return 'An account with this email already exists — log in instead.';
  if (/Password should be at least/i.test(m)) return 'Password must be at least 6 characters.';
  if (/Email not confirmed/i.test(m)) return 'Please confirm your email first (check your inbox).';
  if (/invite not found/i.test(m)) return 'This invite link is not valid.';
  if (/invite already used/i.test(m)) return 'This invite link has already been used. Ask for a new one.';
  if (/invite expired/i.test(m)) return 'This invite link has expired. Ask for a new one.';
  if (/chamber is full/i.test(m)) return 'This chamber is full for its plan. Ask the senior to remove someone or move to a bigger plan.';
  if (/too many members for the/i.test(m)) return 'That plan is too small for everyone already in your chamber. Remove members first.';
  if (/different from the old/i.test(m)) return 'Choose a password different from your old one.';
  if (/rate limit/i.test(m)) return 'Too many attempts — please wait a few minutes and try again.';
  // Used for single requests that nothing sends again later, so it must not promise that. (Sync says "kept on this device" itself.)
  if (/Failed to fetch|NetworkError|network|Load failed/i.test(m)) return 'No internet connection, so we could not confirm this went through. Check your connection and try again.';
  return m;
}
