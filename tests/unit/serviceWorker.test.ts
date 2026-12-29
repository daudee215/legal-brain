// @vitest-environment node
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

function loadWorker() {
  const listeners: Record<string, unknown> = {};
  const ctx: Record<string, unknown> = { self: { addEventListener: (t: string, f: unknown) => (listeners[t] = f) }, URL, Set };
  vm.createContext(ctx);
  vm.runInContext(readFileSync('public/sw.js', 'utf8'), ctx);
  return { ctx, listeners };
}

describe('offline worker', () => {
  it('finds the script and style files a page loads, also inside the inline page data', () => {
    const { ctx } = loadWorker();
    const html =
      '<link rel="stylesheet" href="/_next/static/css/a1b2.css" data-precedence="next"/>' +
      '<script src="/_next/static/chunks/webpack-9f.js" async=""></script>' +
      '<script>self.__next_f.push([1,"2:I[\\"/_next/static/chunks/app/app/today/page-77.js\\"]"])</script>' +
      '<script src="/_next/static/chunks/webpack-9f.js"></script><img src="/icon.png">';
    const staticAssetsIn = ctx.staticAssetsIn as (h: string) => string[];
    expect(staticAssetsIn(html)).toEqual(['/_next/static/css/a1b2.css', '/_next/static/chunks/webpack-9f.js', '/_next/static/chunks/app/app/today/page-77.js']);
  });

  it('saves the pages needed at court, Today among them', () => {
    const { ctx, listeners } = loadWorker();
    vm.runInContext('globalThis.__core = CORE', ctx);
    expect(ctx.__core).toEqual(expect.arrayContaining(['/app/', '/app/today/', '/app/cases/', '/app/case/', '/app/cause-list/', '/app/tasks/', '/app/munshi/']));
    expect(Object.keys(listeners).sort()).toEqual(['activate', 'fetch', 'install', 'notificationclick', 'push', 'pushsubscriptionchange']);
  });
});

describe('hearing reminders in the worker', () => {
  function withRegistration() {
    const { ctx, listeners } = loadWorker();
    const shown: { title: string; opts: Record<string, unknown> }[] = [];
    const self = ctx.self as Record<string, unknown>;
    self.registration = { showNotification: async (title: string, opts: Record<string, unknown>) => void shown.push({ title, opts }) };
    self.location = { origin: 'https://wakeelpropk.com' };
    return { listeners, shown, self };
  }
  const fire = async (fn: unknown, event: Record<string, unknown>) => {
    let wait: Promise<unknown> = Promise.resolve();
    (fn as (e: unknown) => void)({ ...event, waitUntil: (p: Promise<unknown>) => (wait = p) });
    await wait;
  };

  it('shows the pushed note with its tag and page', async () => {
    const { listeners, shown } = withRegistration();
    const data = { json: () => ({ title: 'Tomorrow: 2 hearings', body: 'LHC ×2 — open Wakeel Pro for the list.', tag: 'hearings-2026-12-14', url: '/app/cause-list/' }) };
    await fire(listeners.push, { data });
    expect(shown).toHaveLength(1);
    expect(shown[0].title).toBe('Tomorrow: 2 hearings');
    expect(shown[0].opts).toMatchObject({ tag: 'hearings-2026-12-14', data: { url: '/app/cause-list/' }, icon: '/icons/icon-192.png' });
    // The morning note has the evening one's tag: it takes its place, and must sound again.
    expect(shown[0].opts.renotify).toBe(true);
    await fire(listeners.push, { data: { json: () => ({ title: 'x', tag: '' }) } });
    expect(shown[1].opts).toMatchObject({ tag: undefined, renotify: false }); // sounding again without a tag is an error
  });

  it('falls back safely on a message it cannot read, and never opens another site', async () => {
    const { listeners, shown } = withRegistration();
    await fire(listeners.push, { data: { json: () => JSON.parse('nope'), text: () => 'plain words' } });
    await fire(listeners.push, { data: { json: () => ({ title: 'x', url: 'https://evil.example/' }) } });
    expect(shown[0]).toMatchObject({ title: 'Wakeel Pro', opts: { body: 'plain words', data: { url: '/app/today/' } } });
    expect(shown[1].opts).toMatchObject({ data: { url: '/app/today/' } });
  });

  it('a tap focuses an open window on that page, or opens one', async () => {
    const { listeners, self } = withRegistration();
    const went: string[] = [];
    const opened: string[] = [];
    let closed = false;
    const notification = { close: () => (closed = true), data: { url: '/app/cause-list/' } };
    const win = { url: 'https://wakeelpropk.com/app/', focus: async () => win, navigate: async (u: string) => void went.push(u) };
    self.clients = { matchAll: async () => [win], openWindow: async (u: string) => void opened.push(u) };
    await fire(listeners.notificationclick, { notification });
    expect(closed).toBe(true);
    expect(went).toEqual(['https://wakeelpropk.com/app/cause-list/']);
    self.clients = { matchAll: async () => [], openWindow: async (u: string) => void opened.push(u) };
    await fire(listeners.notificationclick, { notification });
    expect(opened).toEqual(['https://wakeelpropk.com/app/cause-list/']);
  });

  it('takes a new push address when the browser drops the old one', async () => {
    const { listeners, self } = withRegistration();
    const asked: unknown[] = [];
    const options = { userVisibleOnly: true, applicationServerKey: new ArrayBuffer(65) };
    (self.registration as Record<string, unknown>).pushManager = { subscribe: async (o: unknown) => void asked.push(o) };
    await fire(listeners.pushsubscriptionchange, { oldSubscription: { options }, newSubscription: null });
    await fire(listeners.pushsubscriptionchange, { oldSubscription: { options }, newSubscription: {} });
    await fire(listeners.pushsubscriptionchange, { oldSubscription: null, newSubscription: null });
    expect(asked).toEqual([options]);
  });
});
