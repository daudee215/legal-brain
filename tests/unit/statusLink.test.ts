import { afterEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
});

import { getCaseStatus, memberStatusLinks, pickPublicStatus } from '../../src/lib/cloud/statusLinks';
import { courtName, daysUntil, expiryLabel, isStatusToken, shareText, statusUrl } from '../../src/lib/statusLink';

const URDU = /[؀-ۿ]/;
const TOKEN = 'abcDEF0123456789_-abcDEF0123456789_-abcDEF0';

describe('statusUrl', () => {
  it('builds the public link', () => {
    expect(statusUrl(TOKEN, 'https://example.pk')).toBe(`https://example.pk/status/?t=${TOKEN}`);
    expect(statusUrl(TOKEN, 'https://example.pk/')).toBe(`https://example.pk/status/?t=${TOKEN}`);
  });
  it('recognises only 43-character url-safe tokens', () => {
    expect(TOKEN).toHaveLength(43);
    expect(isStatusToken(TOKEN)).toBe(true);
    expect(isStatusToken('short')).toBe(false);
    expect(isStatusToken(`${TOKEN.slice(0, 42)}=`)).toBe(false);
    expect(isStatusToken(null)).toBe(false);
  });
});

describe('getCaseStatus (the real client, a pretend server behind fetch)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (f: () => Promise<Response>) => {
    vi.stubGlobal('fetch', f);
    return getCaseStatus(TOKEN);
  };
  const reply = (status: number, body: string, type = 'application/json') => async () => new Response(body, { status, headers: { 'content-type': type } });

  it('says the link is dead only when the server answered that it knows no such case', async () => {
    expect(await answer(reply(200, 'null'))).toEqual({ ok: false, reason: 'invalid' });
    expect(await answer(reply(200, JSON.stringify({ caseTitle: 'Ali v. State' })))).toMatchObject({ ok: true, status: { caseTitle: 'Ali v. State' } });
  });

  it('offers another try after a dropped connection (in Safari\'s words too) or a server fault', async () => {
    for (const m of ['Failed to fetch', 'Load failed', 'The Internet connection appears to be offline.']) {
      expect(await answer(async () => Promise.reject(new TypeError(m))), m).toEqual({ ok: false, reason: 'network' });
    }
    expect(await answer(reply(502, '<html>Bad gateway</html>', 'text/html'))).toEqual({ ok: false, reason: 'network' });
    expect(await answer(reply(503, JSON.stringify({ code: 'PGRST002', message: 'Could not query the database for the schema cache. Retrying.' })))).toEqual({ ok: false, reason: 'network' });
  });
});

describe('the link itself', () => {
  it('opens in Urdu when asked, with the token always last', () => {
    expect(statusUrl('tok', 'https://example.pk/')).toBe('https://example.pk/status/?t=tok');
    expect(statusUrl('tok', 'https://example.pk', 'ur')).toBe('https://example.pk/status/?lang=ur&t=tok');
  });
  it('counts no days to a date that cannot be read', () => {
    const now = new Date('2026-12-26T06:00:00Z');
    expect(daysUntil('2026-12-28T09:00:00+05:00', now)).toBe(2);
    expect(daysUntil('20277-01-05T09:00:00+05:00', now)).toBe(0);
    expect(daysUntil('', now)).toBe(0);
  });
});

describe('memberStatusLinks', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (status: number, body: unknown) => vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }));
  const missing = { code: 'PGRST202', message: 'Could not find the function public.member_status_links' };

  it('counts them, and counts none on a server that cannot say', async () => {
    answer(200, 3);
    expect(await memberStatusLinks('c1', 'u2')).toBe(3);
    answer(404, missing);
    expect(await memberStatusLinks('c1', 'u2')).toBe(0);
  });

  it('never says they were ended when they were not', async () => {
    answer(200, 3);
    expect(await memberStatusLinks('c1', 'u2', true)).toBe(3);
    answer(404, missing);
    await expect(memberStatusLinks('c1', 'u2', true)).rejects.toMatchObject({ code: 'PGRST202' });
  });
});

describe('shareText', () => {
  const p = { chamberName: 'Khan Law Chambers', caseTitle: 'Ali v. State', url: 'https://example.pk/status/?t=x', days: 30 };
  it('English first, then Urdu (in Urdu script), with the link and days', () => {
    const s = shareText(p, 'en');
    expect(s.startsWith('Assalam-o-Alaikum')).toBe(true);
    expect(s).toContain(p.url);
    expect(s).toContain('30 days');
    expect(s).toContain('Khan Law Chambers');
    const [en, ur] = s.split('\n\n');
    expect(en).not.toMatch(URDU);
    expect(ur).toMatch(URDU);
    expect(ur).toContain('30 دن');
  });
  it('Urdu first when the app is in Urdu, still with both languages and the link', () => {
    const s = shareText(p, 'ur');
    expect(s.startsWith('السلام علیکم')).toBe(true);
    expect(s).toContain('Assalam-o-Alaikum');
    expect(s).toContain(p.url);
  });
});

describe('expiryLabel', () => {
  const now = new Date('2026-11-24T06:00:00Z'); // 11:00 PKT
  it('counts days in Pakistan time', () => {
    expect(expiryLabel('2026-12-01T06:00:00Z', 'en', now)).toBe('Expires in 7 days');
    expect(expiryLabel('2026-11-25T06:00:00Z', 'en', now)).toBe('Expires tomorrow');
    expect(expiryLabel('2026-11-24T15:00:00Z', 'en', now)).toBe('Expires today');
    expect(expiryLabel('2026-11-24T05:00:00Z', 'en', now)).toBe('Expired');
  });
  it('has Urdu labels', () => {
    expect(expiryLabel('2026-12-01T06:00:00Z', 'ur', now)).toMatch(URDU);
    expect(expiryLabel('2026-12-01T06:00:00Z', 'ur', now)).toContain('7');
    expect(expiryLabel('2026-11-24T05:00:00Z', 'ur', now)).toMatch(URDU);
  });
});

describe('courtName / pickPublicStatus', () => {
  it('names shipped courts and never echoes unknown ids', () => {
    expect(courtName('lhc')).toBe('Lahore High Court');
    expect(courtName('<script>')).toBe('');
  });
  it('drops every field it does not know', () => {
    const s = pickPublicStatus({ chamberName: 'C', caseTitle: 'T', caseNo: 'N', courtId: 'lhc', stage: 'S', status: 'pending', nextHearing: null, phone: '0300', fees: 1, notes: ['x'] });
    expect(s && Object.keys(s).sort()).toEqual(['caseNo', 'caseTitle', 'chamberName', 'courtId', 'nextHearing', 'stage', 'status']);
    expect(pickPublicStatus(null)).toBeNull();
    expect(pickPublicStatus([1])).toBeNull();
    expect(pickPublicStatus({ status: 'hacked' })?.status).toBeNull();
  });
});

