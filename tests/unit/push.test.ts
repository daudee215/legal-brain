import { describe, expect, it } from 'vitest';
import { hourLabel } from '../../src/components/reminders/PhoneReminders';
import { DICT } from '../../src/lib/i18n-dict';
import { pushSupport, urlBase64ToBytes, VAPID_PUBLIC_KEY } from '../../src/lib/push';

function fakeWindow(o: { ua: string; platform?: string; touch?: number; standalone?: boolean; push?: boolean; permission?: NotificationPermission }) {
  const nav = { userAgent: o.ua, platform: o.platform ?? 'Linux armv8l', maxTouchPoints: o.touch ?? 5, standalone: o.standalone, ...(o.push === false ? {} : { serviceWorker: {} }) };
  const win: Record<string, unknown> = {
    navigator: nav,
    matchMedia: (q: string) => ({ matches: q === '(display-mode: standalone)' && !!o.standalone }),
  };
  if (o.push !== false) {
    win.PushManager = function PushManager() {};
    win.Notification = { permission: o.permission ?? 'default' };
  }
  return win as unknown as Window;
}

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1';

describe('which phones can get reminders', () => {
  it('Android Chrome can', () => expect(pushSupport(fakeWindow({ ua: ANDROID }))).toBe('ok'));
  it('iPhone in Safari must add the app to the Home Screen first', () => expect(pushSupport(fakeWindow({ ua: IPHONE, push: false }))).toBe('ios-home-screen'));
  it('iPhone from the Home Screen can', () => expect(pushSupport(fakeWindow({ ua: IPHONE, standalone: true }))).toBe('ok'));
  it('an iPad that says it is a Mac is still an iPad', () =>
    expect(pushSupport(fakeWindow({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', platform: 'MacIntel', touch: 5 }))).toBe('ios-home-screen'));
  it('an old browser cannot', () => expect(pushSupport(fakeWindow({ ua: ANDROID, push: false }))).toBe('unsupported'));
  it('notifications blocked for the site', () => expect(pushSupport(fakeWindow({ ua: ANDROID, permission: 'denied' }))).toBe('blocked'));
});

describe('the public key the browser subscribes with', () => {
  it('is an uncompressed P-256 point', () => {
    const bytes = urlBase64ToBytes(VAPID_PUBLIC_KEY);
    expect(bytes.length).toBe(65);
    expect(bytes[0]).toBe(4);
  });
});

describe('hour labels', () => {
  const t = (lang: 'en' | 'ur') => (k: string, v?: Record<string, string | number>) =>
    Object.entries(v ?? {}).reduce((s, [a, b]) => s.split(`{${a}}`).join(String(b)), (DICT as Record<string, { en: string; ur: string }>)[k][lang]);
  it('English', () => {
    expect(hourLabel(7, t('en'))).toBe('7 am');
    expect(hourLabel(18, t('en'))).toBe('6 pm');
    expect(hourLabel(20, t('en'))).toBe('8 pm');
  });
  it('Urdu: morning, evening, night', () => {
    expect(hourLabel(7, t('ur'))).toBe('صبح 7 بجے');
    expect(hourLabel(18, t('ur'))).toBe('شام 6 بجے');
    expect(hourLabel(21, t('ur'))).toBe('رات 9 بجے');
  });
});
