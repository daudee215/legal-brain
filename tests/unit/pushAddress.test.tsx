/** Hearing reminders on a phone whose push address stopped working (src/lib/push.ts, components/shell/RemindersStopped.tsx). */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  down: false,
  updates: [] as Record<string, unknown>[],
  test: { data: null as unknown, error: null as unknown },
}));
vi.mock('../../src/lib/cloud/client', () => ({
  cloudEnabled: true,
  supabase: () => ({
    from: () => ({
      select: () => ({
        eq: (_: string, address: string) => ({
          maybeSingle: async () => (server.down ? { data: null, error: { message: 'Failed to fetch' } } : { data: server.rows.get(address) ?? null, error: null }),
        }),
      }),
      update: (v: Record<string, unknown>) => ({ eq: async () => (server.updates.push(v), { error: null }) }),
    }),
    rpc: async (_: string, a: Record<string, unknown>) => (server.rows.set(String(a.p_endpoint), { lang: a.p_lang, evening_hour: a.p_evening, morning_hour: a.p_morning }), { error: null }),
    functions: { invoke: async () => server.test },
  }),
}));
const cloud = vi.hoisted(() => ({ view: 'on' }));
vi.mock('../../src/components/shell/CloudProvider', () => ({ useCloud: () => cloud }));

import { RemindersStopped } from '../../src/components/shell/RemindersStopped';
import { LanguageProvider } from '../../src/lib/i18n';
import { enablePush, savedPrefs, sendTestPush } from '../../src/lib/push';

/** A browser with (or without) a push address. */
let address: string | null;
let made = 0;
const subscription = () =>
  address && {
    endpoint: address,
    toJSON: () => ({ keys: { p256dh: 'k', auth: 'a' } }),
    unsubscribe: async () => {
      address = null;
      return true;
    },
  };
beforeEach(() => {
  address = 'https://push.example/old-address-0000000001';
  made = 0;
  server.rows.clear();
  server.updates = [];
  server.down = false;
  cloud.view = 'on';
  window.localStorage.clear();
  const reg = {
    pushManager: {
      getSubscription: async () => subscription(),
      subscribe: async () => ((address = `https://push.example/new-address-000000000${++made}`), subscription()),
    },
  };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => reg, ready: Promise.resolve(reg) } });
  vi.stubGlobal('Notification', { requestPermission: async () => 'granted' });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});
const prefs = { lang: 'en' as const, evening: 20, morning: 7 };
const row = { lang: 'en', evening_hour: 20, morning_hour: 7 };

describe('turning reminders on', () => {
  it('takes a new address when the server has dropped the old one', async () => {
    await enablePush(prefs);
    expect(address).toBe('https://push.example/new-address-0000000001');
    expect([...server.rows.keys()]).toEqual([address]);
  });

  it('keeps an address the server knows, and one it could not be asked about', async () => {
    const old = address!;
    server.rows.set(old, row);
    await enablePush(prefs);
    expect(address).toBe(old);
    server.rows.clear();
    server.down = true;
    await enablePush(prefs);
    expect(address).toBe(old);
  });

  it('tells "not on the list" apart from "could not ask"', async () => {
    expect(await savedPrefs()).toBeNull();
    server.down = true;
    await expect(savedPrefs()).rejects.toMatchObject({ message: 'Failed to fetch' });
  });
});

describe('sending a test', () => {
  const reply = (status: number, body: unknown) => {
    server.test = { data: null, error: Object.assign(new Error('Edge Function returned a non-2xx status code'), { name: 'FunctionsHttpError', context: { status, json: async () => body } }) };
  };
  it('counts no phone when none got it or none is on the list', async () => {
    reply(502, { phones: 1, sent: 0 });
    expect(await sendTestPush()).toBe(0);
    reply(404, { error: 'reminders are not on for this account' });
    expect(await sendTestPush()).toBe(0);
  });
  it('still reports a function that is not there', async () => {
    reply(404, { code: 'NOT_FOUND', message: 'Requested function was not found' });
    await expect(sendTestPush()).rejects.toThrow('non-2xx');
  });
});

describe('the notice that reminders stopped', () => {
  const show = async () => {
    vi.useFakeTimers();
    const r = render(
      <LanguageProvider>
        <RemindersStopped />
      </LanguageProvider>,
    );
    await act(async () => void (await vi.advanceTimersByTimeAsync(2100)));
    return r;
  };
  const text = /no longer reach this phone/;

  it('shows when the server lost this phone, even after "Not now" on the invitation, until it is closed', async () => {
    window.localStorage.setItem('lb.push.nudge.hidden', '1');
    const r = await show();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Turn on again' })).toHaveAttribute('href', expect.stringMatching(/^\/app\/account\/?#reminders$/));
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(screen.queryByText(text)).toBeNull();
    r.unmount();
    (await show()).unmount();
    expect(screen.queryByText(text)).toBeNull();
    address = 'https://push.example/another-address-00000009'; // the browser changed it: a new reason
    await show();
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('goes as soon as they are turned on again', async () => {
    await show();
    expect(screen.getByText(text)).toBeInTheDocument();
    await act(() => enablePush(prefs));
    expect(screen.queryByText(text)).toBeNull();
  });

  it('stays quiet offline, when reminders were never on, and when all is well', async () => {
    server.down = true;
    (await show()).unmount();
    server.down = false;
    server.rows.set(address!, row);
    (await show()).unmount();
    address = null;
    await show();
    expect(screen.queryByText(text)).toBeNull();
    expect(server.updates).toEqual([]);
  });

  it('moves the saved reminders to the app’s language, keeping their hours', async () => {
    server.rows.set(address!, { lang: 'en', evening_hour: 21, morning_hour: 6 });
    window.localStorage.setItem('lb.lang', 'ur');
    await show();
    expect(server.updates).toHaveLength(1);
    expect(server.updates[0]).toMatchObject({ lang: 'ur', evening_hour: 21, morning_hour: 6 });
  });
});
