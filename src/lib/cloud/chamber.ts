/**
 * Accounts and chamber membership (everything except the practice data itself, which sync.ts handles).
 * The chosen chamber is remembered on this device under `lb.chamber`, with who chose it under `lb.chamber.by`.
 */
import type { Role } from '../../types';
import { forgetCaselawKeys } from './caselawKeys';
import type { Plan } from '../plans';
import type { Position } from '../positions';
import { currentSubscription } from '../push';
import { dropStoredLogin, liveUserId, storedLogin, supabase } from './client';
import { claimPendingReferral } from './referrals';
import { flushSync, hasUnsyncedChanges, stopSync, unfinishedCopy } from './sync';
import { filesToKeep, forgetOnSignOut } from './forgetOnSignOut';
import { filesWaiting, retryPending } from './storage';
import { flushPrivate, hasUnsyncedPrivate, privateStatus } from '../privateData';

const CHOSEN = 'lb.chamber';
const CHOSEN_BY = 'lb.chamber.by';

/** The chamber to open for the signed-in person, or null when nothing was chosen here (or somebody else chose it). */
export function chosenChamber(): string | null {
  try {
    return chosenBySomeoneElse() ? null : window.localStorage.getItem(CHOSEN);
  } catch {
    return null;
  }
}
/** True when the last person to open a chamber in this browser is not the one signed in now (their login ended by itself). */
export function chosenBySomeoneElse(): boolean {
  try {
    const by = window.localStorage.getItem(CHOSEN_BY);
    const me = storedLogin()?.id;
    return !!by && !!me && by !== me;
  } catch {
    return false;
  }
}
export function chooseChamber(id: string | null) {
  try {
    const me = storedLogin()?.id;
    if (id) window.localStorage.setItem(CHOSEN, id);
    else window.localStorage.removeItem(CHOSEN);
    if (id && me) window.localStorage.setItem(CHOSEN_BY, me);
    else window.localStorage.removeItem(CHOSEN_BY);
  } catch {
    /* ignore */
  }
}

function check<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw r.error;
  return r.data;
}

/** Who is signed in on this device, also when the login cannot be renewed just now (no signal). */
export async function currentUser(): Promise<{ id: string; email: string; name: string } | null> {
  if (!(navigator.onLine === false && storedLogin()?.expired)) {
    const { data } = await supabase().auth.getSession();
    const u = data.session?.user;
    if (u) return { id: u.id, email: u.email ?? '', name: String(u.user_metadata?.name ?? '') };
  }
  const kept = storedLogin();
  return kept && { id: kept.id, email: kept.email, name: kept.name };
}

export async function signIn(email: string, password: string) {
  const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

/** Email confirmation is off on the project, so a new account comes back signed in. `position` (advocate, student…) is kept with the account. */
export async function signUp(name: string, email: string, password: string, position?: Position) {
  const meta = position ? { name: name.trim(), position } : { name: name.trim() };
  const { data, error } = await supabase().auth.signUp({ email: email.trim(), password, options: { data: meta } });
  if (error) throw error;
  if (!data.session) throw new Error('Account created — please confirm your email, then log in.');
}

/** Email a password-reset link. Supabase answers the same whether or not the account exists. */
export async function sendPasswordReset(email: string) {
  const redirectTo = `${window.location.origin}/reset/`;
  const { error } = await supabase().auth.resetPasswordForEmail(email.trim(), { redirectTo });
  if (error) throw error;
}

/** Set a new password for the signed-in user (the reset link signs them in first). */
export async function setNewPassword(password: string) {
  const { error } = await supabase().auth.updateUser({ password });
  if (error) throw error;
}

/** Wait for `p`, but no longer than `ms`; how it ended does not matter. */
const within = (ms: number, p: Promise<unknown>) => Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, ms))]);

/** Send what is still waiting, shared and private, for up to `ms`. True when everything reached the server. */
export async function sendWaiting(ms = 4000): Promise<boolean> {
  if (hasUnsyncedChanges() || hasUnsyncedPrivate()) await within(ms, Promise.all([flushSync(), flushPrivate()]));
  return !hasUnsyncedChanges() && !hasUnsyncedPrivate();
}

/**
 * Stop hearing reminders in this browser: they are about the cases of the person who switched them on.
 * Dropping the browser's own subscription is the part that matters (it works without signal or a login);
 * the server then finds the address dead and forgets it, if the delete here does not get through.
 */
export async function stopRemindersHere(): Promise<void> {
  const sub = await currentSubscription().catch(() => null);
  if (!sub) return;
  await Promise.allSettled([sub.unsubscribe(), supabase().from('push_subscriptions').delete().eq('endpoint', sub.endpoint)]);
  try {
    window.localStorage.removeItem('lb.push.nudge.hidden'); // offer reminders again to whoever signs in next
  } catch {
    /* ignore */
  }
}

/** End the login in this browser, with or without signal. */
async function endLogin() {
  const kept = storedLogin();
  // The library first tries to renew an expired login, for half a minute, before it signs out: pointless with no signal.
  if (!(kept?.expired && navigator.onLine === false)) await within(5000, (async () => supabase().auth.signOut({ scope: 'local' }))());
  dropStoredLogin();
  if (storedLogin()) throw new Error('Could not sign out on this device. Please try again.');
}

/**
 * Send anything waiting, stop syncing and sign out of this browser. What could not be sent stays on this device for
 * the same person (lib/cloud/sync.ts). `everywhere` also ends this person's logins on their other devices first.
 */
export async function signOut(opts: { everywhere?: boolean } = {}): Promise<void> {
  if (opts.everywhere) {
    await liveUserId(); // without signal, say so at once
    const { error } = await supabase().auth.signOut({ scope: 'others' });
    if (error) throw error;
  }
  await sendWaiting();
  await within(3000, stopRemindersHere());
  const files = filesToKeep(); // while the chamber's document list is still here
  stopSync();
  chooseChamber(null);
  forgetCaselawKeys();
  await forgetOnSignOut(files);
  await endLogin();
}

export interface MyChamber {
  id: string;
  name: string;
  role: Role;
}
/** Every chamber this person is in, oldest first. Throws when the server cannot be asked: an empty list means "none". */
export async function myChambers(): Promise<MyChamber[]> {
  const me = await liveUserId();
  if (!me) return [];
  const rows = check(await supabase().from('members').select('chamber_id, role, chambers(name)').eq('user_id', me).order('joined_at')) as unknown as {
    chamber_id: string;
    role: Role;
    chambers: { name: string } | null;
  }[];
  return (rows ?? []).map((r) => ({ id: r.chamber_id, name: r.chambers?.name ?? 'Chamber', role: r.role }));
}

/** Email the signed-in person today's and tomorrow's hearings now. Returns 'sent', 'nothing' (no hearings) , 'no-key' (email not set up on the server) or 'limit' (3 a day). */
export async function sendMyDigest(chamberId: string): Promise<'sent' | 'nothing' | 'no-key' | 'limit'> {
  return String(check(await supabase().rpc('send_my_digest', { p_chamber: chamberId }))) as 'sent' | 'nothing' | 'no-key' | 'limit';
}

export async function createChamber(name: string, myName: string, plan: Plan = 'chamber'): Promise<string> {
  // A second press after the reply was lost, or after the copy of this device's cases stopped half way, must not make a second chamber.
  const mine = await myChambers();
  const made = mine.find((c) => c.id === unfinishedCopy()) ?? mine.find((c) => c.role === 'senior' && c.name === name.trim());
  if (made) return made.id;
  const args = { p_name: name.trim(), p_my_name: myName.trim() };
  const r = await supabase().rpc('create_chamber', { ...args, p_plan: plan });
  // Until supabase/plans.sql is run the server only knows the two-argument version: fall back to it.
  const id = (r.error as { code?: string } | null)?.code === 'PGRST202' ? String(check(await supabase().rpc('create_chamber', args))) : String(check(r));
  // Opened from someone's referral link (lib/cloud/referrals.ts)? Record it; never fails the sign-up.
  await claimPendingReferral(id);
  return id;
}

/** Move a chamber to another plan (senior only; the server refuses one too small for the team). */
export async function setChamberPlan(chamberId: string, plan: Plan) {
  check(await supabase().from('chambers').update({ plan }).eq('id', chamberId));
}

export async function acceptInvite(code: string, myName: string): Promise<string> {
  return String(check(await supabase().rpc('accept_invite', { p_code: code.trim(), p_my_name: myName.trim() })));
}

export interface InvitePeek {
  chamber_name: string;
  role: Role;
  expired: boolean;
  used: boolean;
}
export async function peekInvite(code: string): Promise<InvitePeek | null> {
  const rows = check(await supabase().rpc('peek_invite', { p_code: code.trim() })) as InvitePeek[] | null;
  return rows?.[0] ?? null;
}

export interface Invite {
  code: string;
  role: Role;
  note: string;
  created_at: string;
  expires_at: string;
}
export const inviteLink = (code: string) => `${window.location.origin}/join/?code=${code}`;

export async function createInvite(chamberId: string, role: Role, note = ''): Promise<Invite> {
  const u = await currentUser();
  if (!u) throw new Error('Please log in again.');
  return check(
    await supabase().from('invites').insert({ chamber_id: chamberId, role, note, created_by: u.id }).select('code,role,note,created_at,expires_at').single(),
  ) as Invite;
}

/** Invites not yet used and not expired. */
export async function listInvites(chamberId: string): Promise<Invite[]> {
  return (check(
    await supabase()
      .from('invites')
      .select('code,role,note,created_at,expires_at')
      .eq('chamber_id', chamberId)
      .is('used_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false }),
  ) ?? []) as Invite[];
}

export async function revokeInvite(code: string) {
  check(await supabase().from('invites').delete().eq('code', code));
}

export async function setMemberRole(chamberId: string, userId: string, role: Role) {
  check(await supabase().from('members').update({ role }).eq('chamber_id', chamberId).eq('user_id', userId));
}

export async function removeMember(chamberId: string, userId: string) {
  check(await supabase().from('members').delete().eq('chamber_id', chamberId).eq('user_id', userId));
}

/** Leave a chamber: remove my membership, stop syncing, forget it on this device. */
export async function leaveChamber(chamberId: string) {
  const u = await currentUser();
  if (!u) return;
  // Once the membership is gone the server takes nothing more, so everything must be there first. (Private items on a
  // server without a private store are only on this device, and stay on it.)
  await within(8000, retryPending());
  await sendWaiting(8000);
  if (hasUnsyncedChanges() || (hasUnsyncedPrivate() && privateStatus() !== 'device') || filesWaiting())
    throw new Error('Some of your changes are not saved online yet. Check your connection and try again, so nothing is lost when you leave.');
  await within(4000, retryPending()); // files of documents deleted just now: only a member can remove them
  check(await supabase().from('members').delete().eq('chamber_id', chamberId).eq('user_id', u.id));
  stopSync();
  chooseChamber(null);
}
