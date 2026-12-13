import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { b64, judgmentKey, lockJson } from '../../scripts/lib/caselaw-lock.mjs';
import { loadJudgmentText } from '../../src/lib/caselaw';
import { isLocked, JudgmentLockedError, unlockText } from '../../src/lib/caselawLock';

const MASTER = 'ab'.repeat(32);
const TEXT = { id: 'shc-1', header: ['IN THE HIGH COURT OF SINDH'], body: ['Bail granted.'] };

afterEach(() => {
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe('locked judgment texts', () => {
  it('the build script and the browser agree on keys and format', async () => {
    const key = await judgmentKey(MASTER, 'shc-1');
    const locked = await lockJson(key, JSON.stringify(TEXT));
    expect(isLocked(locked)).toBe(true);
    expect(locked.ct).not.toContain('Bail');
    expect(JSON.parse(await unlockText(locked, b64(key)))).toEqual(TEXT);
  });

  it('files are compressed before they are locked, and older uncompressed files still open', async () => {
    const key = await judgmentKey(MASTER, 'shc-1');
    const long = { ...TEXT, body: Array.from({ length: 200 }, (_, i) => `Paragraph ${i}: the petitioner is admitted to bail.`) };
    const v2 = await lockJson(key, JSON.stringify(long));
    const v1 = await lockJson(key, JSON.stringify(long), 1);
    expect(v2.lock).toBe(2);
    expect(v2.ct.length).toBeLessThan(v1.ct.length / 4);
    expect(JSON.parse(await unlockText(v2, b64(key)))).toEqual(long);
    expect(JSON.parse(await unlockText(v1, b64(key)))).toEqual(long);
  });

  it('a key opens only its own judgment', async () => {
    const locked = await lockJson(await judgmentKey(MASTER, 'shc-1'), JSON.stringify(TEXT));
    await expect(unlockText(locked, b64(await judgmentKey(MASTER, 'shc-2')))).rejects.toThrow();
  });

  it('the lock script locks texts but leaves the lists open, and does nothing without a key', () => {
    const out = mkdtempSync(join(tmpdir(), 'lock-'));
    mkdirSync(join(out, 'caselaw', 'shc'), { recursive: true });
    writeFileSync(join(out, 'caselaw', 'shc', 'index.json'), '[{"id":"shc-1"}]');
    writeFileSync(join(out, 'caselaw', 'shc', 'shc-1.json'), JSON.stringify(TEXT));
    writeFileSync(join(out, 'caselaw', 'precedents.json'), '[]');
    const run = (env: Record<string, string>) => execFileSync(process.execPath, ['scripts/lock-caselaw.mjs', out], { env: { ...process.env, CASELAW_KEY: '', ...env } }).toString();

    expect(run({})).toContain('not set');
    expect(JSON.parse(readFileSync(join(out, 'caselaw', 'shc', 'shc-1.json'), 'utf8'))).toEqual(TEXT);

    expect(run({ CASELAW_KEY: MASTER })).toContain('Locked 1');
    expect(isLocked(JSON.parse(readFileSync(join(out, 'caselaw', 'shc', 'shc-1.json'), 'utf8')))).toBe(true);
    expect(readFileSync(join(out, 'caselaw', 'shc', 'index.json'), 'utf8')).toBe('[{"id":"shc-1"}]');
    expect(run({ CASELAW_KEY: MASTER })).toContain('1 already locked');
  });

  it('the reader opens a locked judgment with a key kept on this device', async () => {
    const key = await judgmentKey(MASTER, 'shc-1');
    const locked = await lockJson(key, JSON.stringify(TEXT));
    window.localStorage.setItem('lb.caselawKeys', JSON.stringify({ 'shc-1': b64(key) }));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(locked))));
    expect(await loadJudgmentText('shc-1')).toEqual(TEXT);
  });

  it('signed out, a locked judgment says to sign in', async () => {
    const locked = await lockJson(await judgmentKey(MASTER, 'shc-1'), JSON.stringify(TEXT));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(locked))));
    const err = await loadJudgmentText('shc-1').catch((e) => e);
    expect(err).toBeInstanceOf(JudgmentLockedError);
    expect((err as JudgmentLockedError).reason).toBe('signed_out');
  });

  it('unlocked files (local builds, before the key is set) still open as before', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(TEXT))));
    expect(await loadJudgmentText('shc-1')).toEqual(TEXT);
  });
});
