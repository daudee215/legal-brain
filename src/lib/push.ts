/**
 * Hearing reminders on this phone (Web Push). The browser gives us an address its push service will deliver
 * to; we keep it in push_subscriptions (supabase/push.sql), and the push-reminders Edge Function sends there
 * the evening before a hearing and that morning, even when the app is closed.
 *
 * Works in Chrome, Edge and Firefox on Android and computers, and on iPhone/iPad (iOS 16.4+) once the app is
 * added to the Home Screen and opened from there.
 */
import { supabase } from './cloud/client';

/** Public half of the VAPID key pair (scripts/push/make-keys.mjs). Public by design; the private half is a Supabase secret. */
export const VAPID_PUBLIC_KEY = 'BErC8ZTcg8xQAngwMfeZONnrllVdiZITXp-xKx2xTQ_JaI0SrvtNREqmBA1T0e3KAEN8sfOyk-9Jv2DoMvYk3ec';

export type PushSupport = 'ok' | 'ios-home-screen' | 'unsupported' | 'blocked';

export interface PushPrefs {
  lang: 'en' | 'ur';
  evening: number;
  morning: number;
}

/** Sent when reminders were turned on or off here, so that a notice about them can go. */
export const PUSH_CHANGE_EVENT = 'lb:push-change';

export const DEFAULT_PREFS: Omit<PushPrefs, 'lang'> = { evening: 20, morning: 7 };
export const EVENING_HOURS = [18, 19, 20, 21, 22];
export const MORNING_HOURS = [6, 7, 8, 9];

function isIos(nav: Navigator): boolean {
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

function standalone(win: Window): boolean {
  return win.matchMedia?.('(display-mode: standalone)').matches || (win.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Can this browser get reminders, and if not, what would make it work. */
export function pushSupport(win: Window = window): PushSupport {
  const nav = win.navigator;
  const has = 'serviceWorker' in nav && 'PushManager' in win && 'Notification' in win;
  if (isIos(nav) && !standalone(win)) return 'ios-home-screen';
  if (!has) return 'unsupported';
  if ((win as Window & { Notification: typeof Notification }).Notification.permission === 'denied') return 'blocked';
  return 'ok';
}

export function urlBase64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const clean = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(clean + '='.repeat((4 - (clean.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration();
  return existing ?? (await navigator.serviceWorker.register('/sw.js'));
}

/** This phone's current subscription, if reminders were switched on here. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

function keysOf(sub: PushSubscription): { p256dh: string; auth: string } {
  const json = sub.toJSON() as { keys?: { p256dh?: string; auth?: string } };
  if (!json.keys?.p256dh || !json.keys.auth) throw new Error('This browser did not give push keys.');
  return { p256dh: json.keys.p256dh, auth: json.keys.auth };
}

async function save(sub: PushSubscription, prefs: PushPrefs): Promise<void> {
  const { p256dh, auth } = keysOf(sub);
  const { error } = await supabase().rpc('push_register', {
    p_endpoint: sub.endpoint,
    p_p256dh: p256dh,
    p_auth: auth,
    p_lang: prefs.lang,
    p_evening: prefs.evening,
    p_morning: prefs.morning,
  });
  if (error) throw error;
}

/**
 * Ask permission, subscribe this phone and save it. Throws 'denied' if the person said no.
 * An address the server no longer has was dropped there because the push service refused it: this phone takes a new one.
 */
export async function enablePush(prefs: PushPrefs): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('denied');
  const reg = await registration();
  await navigator.serviceWorker.ready;
  let old = await reg.pushManager.getSubscription();
  // Only when the server says so: if it cannot be asked just now, the address may well be good.
  if (old && (await savedPrefs().catch(() => undefined)) === null) {
    await old.unsubscribe();
    old = null;
  }
  const sub =
    old ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(VAPID_PUBLIC_KEY) }));
  await save(sub, prefs);
  window.dispatchEvent(new Event(PUSH_CHANGE_EVENT));
}

/** Change the hours or language for this phone. */
export async function updatePush(prefs: PushPrefs): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) throw new Error('Reminders are not on for this phone.');
  const { error } = await supabase()
    .from('push_subscriptions')
    .update({ lang: prefs.lang, evening_hour: prefs.evening, morning_hour: prefs.morning, updated_at: new Date().toISOString() })
    .eq('endpoint', sub.endpoint);
  if (error) throw error;
}

/**
 * Read this phone's saved hours, or null when the server has no row for it (e.g. signed in as someone else, or its address
 * stopped working). Throws when the server could not be asked.
 */
export async function savedPrefs(): Promise<(PushPrefs & { endpoint: string }) | null> {
  const sub = await currentSubscription();
  if (!sub) return null;
  const { data, error } = await supabase().from('push_subscriptions').select('lang,evening_hour,morning_hour').eq('endpoint', sub.endpoint).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as { lang: 'en' | 'ur'; evening_hour: number; morning_hour: number };
  return { endpoint: sub.endpoint, lang: row.lang, evening: row.evening_hour, morning: row.morning_hour };
}

/** Switch reminders off on this phone: forget the server row, then unsubscribe. */
export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await supabase().from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
  window.dispatchEvent(new Event(PUSH_CHANGE_EVENT));
}

/** Ask the server to send a test message to this person's phones. Resolves to how many got it. */
export async function sendTestPush(): Promise<number> {
  const { data, error } = await supabase().functions.invoke('push-reminders', { body: { test: true } });
  if (error) {
    // It answers with an error status when no phone got the message, or none is on its list: that is "none", not a fault.
    const reply = (error as { context?: Partial<Response> }).context;
    const said = (await reply?.json?.().catch(() => null)) as { sent?: number; error?: string } | null | undefined;
    if (said?.sent === 0 || said?.error === 'reminders are not on for this account') return 0;
    throw error;
  }
  return Number((data as { sent?: number } | null)?.sent ?? 0);
}
