import { afterEach, describe, expect, it } from 'vitest';
import { callFunction, isCacheable, loadChats, parseAnswer, practiceNames, requestCreditsMailto, saveChats, shortCitation, type Chat, type Passage } from '../../src/lib/assistant';
import { SUPPORT_EMAIL } from '../../src/lib/legal';

const credits = { balance: 3, bonus: 0, allowance: 30, resetsAt: '2026-12-01T00:00:00+05:00' };
const P1: Passage = { tag: 'P1', kind: 'judgment', id: 'sc-1', citation: 'Ali v. The State, 2020 SCMR 1, Supreme Court of Pakistan', href: '/app/case-law/read/?id=sc-1', text: '' };
const P2: Passage = { tag: 'P2', kind: 'statute', id: 'crpc-1898#497', citation: 'Code of Criminal Procedure 1898, section 497 (Bail)', href: '/app/laws/crpc-1898/#s-497', text: '' };

const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

describe('callFunction', () => {
  it('sends the token and the body, and reads an answer', async () => {
    let seen: RequestInit | undefined;
    const r = await callFunction('https://x/functions/v1/assistant', 'tok', 'anon', { action: 'ask' }, (async (_u: string, init?: RequestInit) => {
      seen = init;
      return new Response(JSON.stringify({ answer: 'A [P1]', lang: 'ur', cached: true, credits }), { status: 200 });
    }) as typeof fetch);
    expect((seen?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(String(seen?.body))).toEqual({ action: 'ask' });
    expect(r).toEqual({ kind: 'ok', credits, answer: 'A [P1]', lang: 'ur', cached: true, truncated: false, refused: false });
  });
  it('says which passages the answer was written from, when the function does', async () => {
    const call = (body: unknown) => callFunction('u', 't', 'k', {}, reply(200, body) as unknown as typeof fetch);
    expect(await call({ answer: 'A', credits, used: ['P1', 7] })).toMatchObject({ used: ['P1'] });
    expect(await call({ answer: 'A', credits })).toMatchObject({ used: undefined });
  });
  it('maps the not-set-up, out-of-credits, signed-out and failure replies', async () => {
    const call = (f: () => Promise<Response>) => callFunction('u', 't', 'k', {}, f as unknown as typeof fetch);
    expect(await call(reply(503, { error: 'not_configured' }))).toEqual({ kind: 'not_configured' });
    expect(await call(reply(404, { code: 'NOT_FOUND' }))).toEqual({ kind: 'not_configured' });
    expect(await call(async () => Promise.reject(new TypeError('Failed to fetch')))).toEqual({ kind: 'unreachable' });
    expect(await call(reply(402, { error: 'no_credits', credits }))).toEqual({ kind: 'no_credits', credits });
    expect(await call(reply(401, { error: 'signed_out' }))).toEqual({ kind: 'signed_out' });
    expect(await call(reply(502, { error: 'model_failed', credits }))).toEqual({ kind: 'error', credits });
  });
});

describe('parseAnswer', () => {
  it('turns [P1] tags into citations, keeps unknown tags as text, and splits bullets', () => {
    const blocks = parseAnswer('Bail is the rule [P1, P2].\n\n- **Further inquiry** applies [P1]\n- Unknown [P9]\n## Heading', [P1, P2]);
    expect(blocks[0]).toEqual({ t: 'p', parts: [{ t: 'text', s: 'Bail is the rule ' }, { t: 'cite', p: P1 }, { t: 'cite', p: P2 }, { t: 'text', s: '.' }] });
    expect(blocks[1]).toEqual({ t: 'li', parts: [{ t: 'bold', s: 'Further inquiry' }, { t: 'text', s: ' applies ' }, { t: 'cite', p: P1 }] });
    expect(blocks[2]).toEqual({ t: 'li', parts: [{ t: 'text', s: 'Unknown ' }, { t: 'text', s: '[P9]' }] });
    expect(blocks[3]).toEqual({ t: 'p', parts: [{ t: 'text', s: 'Heading' }] });
  });
  it('labels citation chips with the reported citation or the statute section', () => {
    expect(shortCitation(P1)).toBe('2020 SCMR 1');
    expect(shortCitation(P2)).toBe('Code of Criminal Procedure 1898, section 497');
  });
});

describe('the shared answer cache, client side', () => {
  it('keeps out questions that name a client or a party from the practice', () => {
    const names = practiceNames({ clients: [{ name: 'Rashid Mehmood' }], cases: [{ title: 'Rashid Mehmood v. The State' }, { title: 'Bilqees Bibi vs Province of Punjab' }] });
    expect(names).toEqual(expect.arrayContaining(['rashid mehmood', 'bilqees bibi']));
    expect(names).not.toContain('the state');
    expect(isCacheable('Can rashid mehmood get bail?', names)).toBe(false);
    expect(isCacheable('What is pre-arrest bail?', names)).toBe(true);
  });
  it('knows the two parties however the title is written, and leaves out the State', () => {
    const cases = ['Imran Butt V/S Sadia Noor', 'Akram-vs-The State', 'محمد اسلم بنام سرکار', 'Nadia Khan v. Tariq Khan (Maintenance)'].map((title) => ({ title }));
    expect(practiceNames({ clients: [], cases })).toEqual(['imran butt', 'sadia noor', 'akram', 'محمد اسلم', 'nadia khan', 'tariq khan']);
  });
});

describe('request more credits', () => {
  it('is an email to support, with no payment', () => {
    const m = requestCreditsMailto('a@b.pk', credits);
    expect(m.startsWith(`mailto:${SUPPORT_EMAIL}?subject=`)).toBe(true);
    expect(decodeURIComponent(m)).toContain('a@b.pk');
  });
});

describe('chats stay on this device, per person', () => {
  afterEach(() => window.localStorage.clear());
  it('saves and loads per user id, and clearing removes them', () => {
    const chat: Chat = { id: '1', at: '', question: 'q', answer: 'a', lang: 'en', passages: [] };
    saveChats('u1', [chat]);
    expect(loadChats('u1')).toEqual([chat]);
    expect(loadChats('u2')).toEqual([]);
    saveChats('u1', []);
    expect(window.localStorage.getItem('lb.assistant.chats.u1')).toBeNull();
  });
});
