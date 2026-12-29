// @vitest-environment node
/** The offline worker (public/sw.js) run against a small pretend site, network and cache store. */
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { beforeEach, describe, expect, it } from 'vitest';

const SITE = 'https://wakeelpropk.com';
const full = (u: string) => new URL(u, SITE).href;
type Req = { url: string; method?: string; mode?: string };
type Answer = { body: string; status?: number; type?: string; headers?: Record<string, string> };

class FakeCache {
  items = new Map<string, Response>();
  full = false;
  private urlOf(r: Req | string) {
    return full(typeof r === 'string' ? r : r.url);
  }
  private find(r: Req | string, o?: { ignoreSearch?: boolean }) {
    const want = this.urlOf(r);
    return [...this.items.keys()].find((k) => k === want || (o?.ignoreSearch && k.split('?')[0] === want.split('?')[0]));
  }
  async match(r: Req | string, o?: { ignoreSearch?: boolean }) {
    const k = this.find(r, o);
    return k ? this.items.get(k)!.clone() : undefined;
  }
  async put(r: Req | string, res: Response) {
    if (this.full) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    this.items.delete(this.urlOf(r));
    const body = await res.arrayBuffer().catch(() => {
      throw Object.assign(new Error('Cache.put() encountered a network error'), { name: 'NetworkError' }); // as Chrome says it
    });
    const kept = new Response(body, { status: res.status, headers: res.headers });
    this.items.set(this.urlOf(r), kept);
  }
  async delete(r: Req | string, o?: { ignoreSearch?: boolean }) {
    let any = false;
    for (let k = this.find(r, o); k; k = this.find(r, o)) any = this.items.delete(k);
    return any;
  }
  async keys() {
    return [...this.items.keys()].map((url) => ({ url }));
  }
}

/** One phone: its saved things stay when a new worker takes over. */
class Phone {
  store = new Map<string, FakeCache>();
  site: Record<string, Answer> = {};
  /** 'hung': the phone shows signal but nothing arrives. */
  net: 'on' | 'off' | 'hung' = 'on';
  asked: string[] = [];
  now = Date.parse('2026-12-28T04:00:00Z');
  /** Requests for which nothing arrives, or the connection drops. */
  hang: (path: string) => boolean = () => false;
  drop: (path: string) => boolean = () => false;
  /** Requests whose answer starts to arrive and then breaks off. */
  cut: (path: string) => boolean = () => false;
  claimed = 0;
  /** How long the worker was ready to wait, each time it waited. */
  waits: number[] = [];

  start(source = readFileSync('public/sw.js', 'utf8')) {
    const listeners: Record<string, (e: unknown) => void> = {};
    const now = () => this.now;
    const ctx: Record<string, unknown> = {
      URL,
      Response,
      // The worker's few seconds of patience pass at once here.
      setTimeout: (f: () => void, ms: number) => (this.waits.push(ms), setTimeout(f, 30)),
      Date: Object.assign(function () {}, { now, parse: Date.parse }),
      caches: {
        open: async (n: string) => this.store.get(n) ?? (this.store.set(n, new FakeCache()), this.store.get(n)!),
        keys: async () => [...this.store.keys()],
        delete: async (n: string) => this.store.delete(n),
        match: async (r: string, o: { cacheName: string }) => this.store.get(o.cacheName)?.match(r),
      },
      fetch: async (r: Req | string, init?: { method?: string }) => {
        const url = new URL(typeof r === 'string' ? r : r.url, SITE);
        const path = url.pathname + url.search;
        this.asked.push(`${init?.method === 'HEAD' ? 'HEAD ' : ''}${path}`);
        if (this.net === 'hung' || this.hang(path)) return new Promise(() => {});
        if (this.net === 'off' || this.drop(path)) throw Object.assign(new Error('Failed to fetch'), { name: 'TypeError' });
        const a = this.site[path] ?? this.site[url.pathname];
        if (!a) return new Response('GitHub 404', { status: 404, headers: { 'content-type': 'text/html' } });
        const half = new ReadableStream({ start: (c) => c.error(new Error('broken off')) });
        return new Response(this.cut(path) ? half : a.body, { status: a.status ?? 200, headers: { 'content-type': a.type ?? 'text/html; charset=utf-8', date: new Date(this.now).toUTCString(), ...a.headers } });
      },
      self: {
        addEventListener: (t: string, f: (e: unknown) => void) => (listeners[t] = f),
        location: { origin: SITE },
        skipWaiting: async () => {},
        clients: { claim: async () => void this.claimed++ },
      },
    };
    vm.createContext(ctx);
    vm.runInContext(source, ctx);
    const life = async (type: string) => {
      const waits: Promise<unknown>[] = [];
      listeners[type]({ waitUntil: (p: Promise<unknown>) => waits.push(p) });
      await Promise.all(waits);
    };
    return {
      ctx,
      install: () => life('install'),
      activate: () => life('activate'),
      /** Open an address, or fetch a file from a page. `rest` finishes what goes on after the answer. */
      ask: async (path: string, mode = 'cors') => {
        const waits: Promise<unknown>[] = [];
        let answer: Promise<Response> | Response | undefined;
        listeners.fetch({
          request: { url: full(path), method: 'GET', mode },
          respondWith: (r: Promise<Response>) => (answer = r),
          waitUntil: (p: Promise<unknown>) => waits.push(p),
        });
        const res = await answer;
        return { res, text: res ? await res.text() : null, rest: () => Promise.all(waits) };
      },
    };
  }
}

const page = (name: string, release: number) => ({ body: `<html>${name} r${release}<script src="/_next/static/chunks/main-${release}.js"></script><script src="/_next/static/chunks/${name}-${release}.js"></script></html>` });
const PAGES = ['/app/', '/app/today/', '/app/cases/', '/app/case/', '/app/cause-list/', '/app/diary/', '/app/tasks/', '/app/deadlines/', '/app/clients/', '/app/munshi/', '/app/documents/', '/app/case-law/', '/app/case-law/read/'];
const nameOf = (path: string) => path.split('/').filter(Boolean).pop()!;

function publish(phone: Phone, release: number) {
  phone.site = { '/status/': { body: 'status' }, '/app/today/index.txt': { body: '0:{"b":"x"}', type: 'text/plain' } };
  for (const p of PAGES) {
    phone.site[p] = page(nameOf(p), release);
    phone.site[`/_next/static/chunks/${nameOf(p)}-${release}.js`] = { body: `js ${nameOf(p)} ${release}`, type: 'text/javascript' };
  }
  phone.site[`/_next/static/chunks/main-${release}.js`] = { body: `js main ${release}`, type: 'text/javascript' };
}

let phone: Phone;
beforeEach(() => {
  phone = new Phone();
  publish(phone, 1);
});
const installed = async () => {
  const w = phone.start();
  await w.install();
  await w.activate();
  return w;
};

describe('opening pages without internet', () => {
  it('opens every court page, Deadlines & Tasks and Munshi Mode among them, even if never visited', async () => {
    const w = await installed();
    phone.net = 'off';
    for (const p of ['/app/', '/app/today/', '/app/tasks/', '/app/tasks/?tab=deadlines', '/app/munshi/', '/app/case/?id=c1', '/app/deadlines/']) {
      expect((await w.ask(p, 'navigate')).text, p).toContain(`${nameOf(p.split('?')[0])} r1`);
    }
  });

  it('a tap that Next.js turns into "…/index.txt" goes on to the page itself, with its question mark part', async () => {
    const w = await installed();
    phone.net = 'off';
    const { res } = await w.ask('/app/case/index.txt?id=c1', 'navigate');
    expect(res!.status).toBe(302);
    expect(res!.headers.get('location')).toBe(`${SITE}/app/case/?id=c1`);
    // also with signal: the data file itself is never shown as a page, nor saved as one
    phone.net = 'on';
    expect((await w.ask('/app/today/index.txt', 'navigate')).res!.headers.get('location')).toBe(`${SITE}/app/today/`);
    expect([...phone.store.get('lb-v3-pages')!.items.keys()].some((k) => k.includes('index.txt'))).toBe(false);
  });

  it('a page that was never saved says so and links to those that were, instead of showing the dashboard', async () => {
    const w = await installed();
    phone.net = 'off';
    const { text } = await w.ask('/app/documents/', 'navigate');
    expect(text).toContain('This page is not saved on this device');
    expect(text).toContain('یہ صفحہ اس ڈیوائس پر محفوظ نہیں');
    expect(text).toContain('href="/app/today/"');
    expect(text).not.toContain('app r1');
  });

  it('every page it saves exists, and none only sends the visitor to a page that is not saved', () => {
    const { ctx } = phone.start();
    vm.runInContext('globalThis.__core = CORE', ctx);
    const core = ctx.__core as string[];
    for (const p of core) {
      const file = `src/app${p}page.tsx`;
      expect(existsSync(file), file).toBe(true);
      const to = readFileSync(file, 'utf8').match(/<Redirect to="([^"?]+)/)?.[1];
      if (to) expect(core, `${p} goes to ${to}`).toContain(to);
    }
  });
});

describe('a weak or failing connection', () => {
  it('shows the saved page after a few seconds when nothing arrives', async () => {
    const w = await installed();
    phone.net = 'hung';
    expect((await w.ask('/app/today/', 'navigate')).text).toContain('today r1');
  });

  it('a tap whose data does not arrive ends at the saved page, without waiting twice', async () => {
    const w = await installed();
    phone.net = 'hung';
    const data = await w.ask('/app/today/index.txt?_rsc=abc');
    expect(data.res!.type).toBe('error'); // Next.js then opens the address itself
    const { res } = await w.ask('/app/today/index.txt', 'navigate');
    expect((await w.ask(new URL(res!.headers.get('location')!).pathname, 'navigate')).text).toContain('today r1');
    expect(phone.waits).toEqual([8000, 500]);
    phone.net = 'on';
    expect((await w.ask('/app/today/index.txt?_rsc=abc')).text).toContain('"b":"x"');
  });

  it('is given its time again once something arrives: slow is not dead', async () => {
    const w = await installed();
    const late: (() => void)[] = [];
    const fetchNow = w.ctx.fetch as (...a: unknown[]) => Promise<Response>;
    w.ctx.fetch = async (...a: unknown[]) => (await new Promise<void>((r) => late.push(r)), fetchNow(...a));
    expect((await w.ask('/app/today/index.txt?_rsc=a')).res!.type).toBe('error');
    late[0]();
    await new Promise((r) => setTimeout(r, 5));
    await w.ask('/app/today/index.txt?_rsc=b');
    expect(phone.waits).toEqual([8000, 8000]);
  });

  it('keeps waiting for a page that is not saved', async () => {
    const w = await installed();
    phone.net = 'hung';
    const first = await Promise.race([w.ask('/app/documents/', 'navigate'), new Promise((r) => setTimeout(() => r('waiting'), 120))]);
    expect(first).toBe('waiting');
  });

  it('shows the saved page when the site has a fault, but a real "not found" as it is', async () => {
    const w = await installed();
    phone.site['/app/today/'] = { body: 'GitHub 503', status: 503 };
    expect((await w.ask('/app/today/', 'navigate')).text).toContain('today r1');
    expect((await w.ask('/app/nothing/', 'navigate')).res!.status).toBe(404);
  });

  it('a new release whose scripts do not arrive leaves the saved page working', async () => {
    const w = await installed();
    publish(phone, 2);
    phone.drop = (p) => p.endsWith('.js');
    expect((await w.ask('/app/today/', 'navigate')).text).toContain('today r1');
    phone.net = 'off';
    const { text } = await w.ask('/app/today/', 'navigate');
    expect(text).toContain('today r1');
    expect((await w.ask('/_next/static/chunks/today-1.js')).text).toBe('js today 1');
  });

  it('the same when a script breaks off half way, or the site has a fault or no such file', async () => {
    const w = await installed();
    publish(phone, 2);
    phone.cut = (p) => p.endsWith('.js');
    expect((await w.ask('/app/today/', 'navigate')).text).toContain('today r1');
    phone.cut = () => false;
    phone.site['/_next/static/chunks/today-2.js'] = { body: 'GitHub 503', status: 503 };
    expect((await w.ask('/app/today/', 'navigate')).text).toContain('today r1');
    delete phone.site['/_next/static/chunks/today-2.js'];
    expect((await w.ask('/app/today/', 'navigate')).text).toContain('today r1');
    publish(phone, 2);
    expect((await w.ask('/app/today/', 'navigate')).text).toContain('today r2');
  });

  it('a slow new release is still saved for next time', async () => {
    const w = await installed();
    publish(phone, 2);
    let go = () => {};
    const slow = new Promise<void>((r) => (go = r));
    const fetchNow = w.ctx.fetch as (...a: unknown[]) => Promise<Response>;
    w.ctx.fetch = async (...a: unknown[]) => (await slow, fetchNow(...a));
    const first = await w.ask('/app/today/', 'navigate');
    expect(first.text).toContain('today r1');
    go();
    await first.rest();
    phone.net = 'off';
    expect((await w.ask('/app/today/', 'navigate')).text).toContain('today r2');
  });

  it('shows the new page when the phone has no room left to save it', async () => {
    const w = await installed();
    publish(phone, 2);
    for (const c of phone.store.values()) c.full = true;
    expect((await w.ask('/app/today/', 'navigate')).text).toContain('today r2');
  });
});

describe('new releases', () => {
  it('reach every saved page, also when only the Play app’s address is ever opened', async () => {
    const w = await installed();
    publish(phone, 2);
    phone.now += 13 * 3600 * 1000;
    await (await w.ask('/app/?src=play', 'navigate')).rest();
    phone.net = 'off';
    expect((await w.ask('/app/?src=play', 'navigate')).text).toContain('app r2');
    expect((await w.ask('/app/today/', 'navigate')).text).toContain('today r2');
    expect((await w.ask('/_next/static/chunks/today-2.js')).text).toBe('js today 2');
  });

  it('are looked for twice a day at most, so opening pages does not use up mobile data', async () => {
    const w = await installed();
    phone.asked = [];
    phone.now += 3600 * 1000;
    await (await w.ask('/app/', 'navigate')).rest();
    expect(phone.asked).toEqual(['/app/']);
  });

  it('files of old releases go once the site no longer has them, never one still in use', async () => {
    const w = await installed();
    phone.site['/_next/static/chunks/pdf-9.js'] = { body: 'js pdf', type: 'text/javascript' };
    await (await w.ask('/_next/static/chunks/pdf-9.js')).rest();
    publish(phone, 2);
    phone.site['/_next/static/chunks/pdf-9.js'] = { body: 'js pdf', type: 'text/javascript' };
    phone.now += 40 * 24 * 3600 * 1000;
    await (await w.ask('/app/', 'navigate')).rest();
    const kept = [...phone.store.get('lb-v3-static')!.items.keys()].map((k) => k.split('/').pop());
    expect(kept).toContain('pdf-9.js');
    expect(kept).toContain('today-2.js');
    expect(kept).not.toContain('today-1.js');
  });
});

describe('taking over from the worker already on phones', () => {
  /** What the worker of 11 December left: pages under full addresses, one data file saved as a page. */
  async function oldPhone() {
    const pages = new FakeCache();
    const files = new FakeCache();
    phone.store.set('lb-v3-pages', pages).set('lb-v3-static', files).set('wakeel-smart-search', new FakeCache());
    for (const p of ['/app/', '/app/today/']) {
      await pages.put(p, new Response(phone.site[p].body));
      await files.put(`/_next/static/chunks/${nameOf(p)}-1.js`, new Response('js'));
    }
    await files.put('/_next/static/chunks/main-1.js', new Response('js'));
    await pages.put('/app/today/index.txt', new Response('0:{}'));
    await pages.put('/status/?t=abc', new Response('status'));
    await pages.put('/app/documents/?folder=x', new Response(phone.site['/app/documents/'].body));
    await files.put('/_next/static/chunks/documents-1.js', new Response('js'));
  }

  it('with no signal during the update, everything saved before still opens', async () => {
    await oldPhone();
    phone.net = 'off';
    const w = await installed();
    expect(phone.claimed).toBe(1);
    for (const p of ['/app/', '/app/today/', '/app/documents/']) expect((await w.ask(p, 'navigate')).text, p).toContain(' r1');
    expect([...phone.store.keys()].sort()).toEqual(['lb-v3-pages', 'lb-v3-static', 'wakeel-smart-search']);
    const left = [...phone.store.get('lb-v3-pages')!.items.keys()];
    expect(left.filter((k) => k.includes('?') || k.includes('index.txt') || k.includes('/status'))).toEqual([]);
  });

  it('a page the old worker saved without all its scripts is not served as if it worked', async () => {
    await oldPhone();
    await phone.store.get('lb-v3-static')!.delete('/_next/static/chunks/today-1.js');
    phone.net = 'off';
    const w = await installed();
    expect((await w.ask('/app/today/', 'navigate')).text).toContain('This page is not saved on this device');
    expect((await w.ask('/app/', 'navigate')).text).toContain('app r1');
  });

  it('of two saved copies of a page, one that works is kept', async () => {
    await oldPhone();
    const pages = phone.store.get('lb-v3-pages')!;
    const files = phone.store.get('lb-v3-static')!;
    publish(phone, 2);
    await pages.put('/app/?src=play', new Response(phone.site['/app/'].body));
    for (const f of ['main', 'app']) await files.put(`/_next/static/chunks/${f}-2.js`, new Response('js'));
    await files.delete('/_next/static/chunks/app-1.js');
    phone.net = 'off';
    const w = await installed();
    expect((await w.ask('/app/', 'navigate')).text).toContain('app r2');
  });

  it('a worker with other cache names stays in charge until the new one can open the app offline', async () => {
    phone.store.set('lb-v2-pages', new FakeCache());
    phone.net = 'off';
    await expect(phone.start().install()).rejects.toThrow('Not everything was saved');
    expect(phone.store.has('lb-v2-pages')).toBe(true);
    phone.net = 'on';
    await installed();
    expect(phone.store.has('lb-v2-pages')).toBe(false);
  });
});

describe('judgments, lists, the Urdu font and the logo', () => {
  const J = '/caselaw/lhc/lhc-1.json';

  it('a judgment opened before can be read again offline, and online the newest text wins', async () => {
    phone.site[J] = { body: '{"v":1}', type: 'application/json' };
    const w = await installed();
    await (await w.ask(J)).rest();
    phone.site[J] = { body: '{"v":2}', type: 'application/json' };
    const again = await w.ask(J);
    expect(again.text).toBe('{"v":2}');
    await again.rest();
    phone.net = 'off';
    expect((await w.ask(J)).text).toBe('{"v":2}');
    await expect(w.ask('/caselaw/lhc/lhc-2.json')).rejects.toThrow('Failed to fetch');
  });

  it('the page that shows it is kept with it, although moving inside the app saves no page', async () => {
    phone.site[J] = { body: '{"v":1}', type: 'application/json' };
    const w = await installed();
    phone.net = 'off';
    expect((await w.ask('/app/case-law/read/?id=lhc-1', 'navigate')).text).toContain('This page is not saved on this device');
    phone.net = 'on';
    await (await w.ask(J)).rest();
    phone.net = 'off';
    expect((await w.ask('/app/case-law/read/?id=lhc-1', 'navigate')).text).toContain('read r1');
    expect((await w.ask('/app/case-law/', 'navigate')).text).toContain('case-law r1');
    // and it follows new releases like the court pages
    phone.net = 'on';
    publish(phone, 2);
    phone.now += 13 * 3600 * 1000;
    await (await w.ask('/app/', 'navigate')).rest();
    phone.net = 'off';
    expect((await w.ask('/app/case-law/read/?id=lhc-1', 'navigate')).text).toContain('read r2');
  });

  it('keeps the last few hundred judgments only', async () => {
    const w = await installed();
    for (let i = 0; i < 305; i++) {
      phone.site[`/caselaw/shc/shc-${i}.json`] = { body: '{}', type: 'application/json' };
      await (await w.ask(`/caselaw/shc/shc-${i}.json`)).rest();
    }
    const kept = [...phone.store.get('wakeel-judgments')!.items.keys()];
    expect(kept).toHaveLength(300);
    expect(kept[0]).toContain('shc-5.json');
  });

  it('a list asked for by version is downloaded once, and an older one is used when offline', async () => {
    phone.site['/caselaw/lhc/index.json'] = { body: '[1]', type: 'application/json' };
    const w = await installed();
    await (await w.ask('/caselaw/lhc/index.json?v=aaa')).rest();
    phone.asked = [];
    expect((await w.ask('/caselaw/lhc/index.json?v=aaa')).text).toBe('[1]');
    expect(phone.asked).toEqual([]);
    phone.net = 'off';
    expect((await w.ask('/caselaw/lhc/index.json?v=bbb')).text).toBe('[1]');
    phone.net = 'on';
    phone.site['/caselaw/lhc/index.json'] = { body: '[2]', type: 'application/json' };
    await (await w.ask('/caselaw/lhc/index.json?v=bbb')).rest();
    expect([...phone.store.get('wakeel-lists')!.items.keys()]).toEqual([full('/caselaw/lhc/index.json?v=bbb')]);
  });

  it('the Urdu font and the logo stay after their first use', async () => {
    const font = '/fonts/noto-nastaliq-urdu-arabic.woff2';
    phone.site[font] = { body: 'font', type: 'font/woff2' };
    phone.site['/brand/mark.png'] = { body: 'logo', type: 'image/png' };
    const w = await installed();
    for (const f of [font, '/brand/mark.png']) await (await w.ask(f)).rest();
    phone.net = 'off';
    expect((await w.ask(font)).text).toBe('font');
    expect((await w.ask('/brand/mark.png')).text).toBe('logo');
    await phone.start().activate(); // and through an update of the worker
    expect(phone.store.has('wakeel-look-1')).toBe(true);
  });

  it('leaves client status links and other sites alone', async () => {
    const w = await installed();
    expect((await w.ask('/status/?t=abc', 'navigate')).res).toBeUndefined();
    expect((await w.ask('https://x.supabase.co/rest/v1/members')).res).toBeUndefined();
  });
});
