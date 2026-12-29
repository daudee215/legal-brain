// @vitest-environment node
/** The nightly off-site backup and the lawyers' documents: what is copied, and what makes the run fail. */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fileProblems } from '../../scripts/backup/check-backup.mjs';
import { open, seal } from '../../scripts/backup/crypto.mjs';
import { backUp } from '../../scripts/backup/offsite-backup.mjs';

vi.setConfig({ testTimeout: 20_000 }); // every file is sealed with a slow key, and the check runs as its own program
const pass = 'correct horse battery staple 42';
let work = '';
beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'wpb-files-'));
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(work, { recursive: true, force: true });
});

type Stored = Record<string, { bytes: string; tag?: string }>;
type Hooks = { download?: (path: string) => Response | undefined; list?: (prefix: string) => Response | undefined; rows?: Record<string, unknown[]> };
const ROWS: Record<string, unknown[]> = {
  chambers: [{ id: 'c1' }],
  members: [{ chamber_id: 'c1', user_id: 'u1', role: 'senior' }],
  chamber_data: [{ chamber_id: 'c1', data: { docs: [{ id: 'd1', storagePath: 'c1/d1-Plaint.pdf' }] } }],
  chamber_billing: [{ chamber_id: 'c1', data: {} }],
};

/** Stands in for Supabase: these files, unless a hook answers first. */
function server(files: Stored, hooks: Hooks = {}) {
  const downloads: string[] = [];
  const send = async (path: string, init: RequestInit = {}) => {
    const table = /^\/rest\/v1\/(\w+)/.exec(path)?.[1];
    const rows = { ...ROWS, ...hooks.rows }[table ?? ''];
    if (table) return rows ? Response.json(rows) : new Response('', { status: 404 });
    if (path.includes('/object/list/')) {
      const { prefix } = JSON.parse(String(init.body));
      const own = hooks.list?.(prefix);
      if (own) return own;
      const at = prefix ? `${prefix}/` : '';
      const inside = Object.keys(files).filter((p) => p.startsWith(at)).map((p) => p.slice(at.length));
      const folders = [...new Set(inside.filter((p) => p.includes('/')).map((p) => p.split('/')[0]))];
      return Response.json([
        ...folders.map((name) => ({ name, id: null })),
        ...inside.filter((p) => !p.includes('/')).map((name) => {
          const f = files[at + name];
          return { name, id: at + name, updated_at: '2026-12-20T05:00:00Z', metadata: { size: f.bytes.length, eTag: f.tag ?? `"${f.bytes}"`, mimetype: 'application/pdf' } };
        }),
      ]);
    }
    const file = decodeURIComponent(path.split('/chamber-files/')[1]);
    downloads.push(file);
    return hooks.download?.(file) ?? (files[file] ? new Response(files[file].bytes) : new Response('{"error":"not_found"}', { status: 400 }));
  };
  return { send, downloads };
}

const run = async (s: ReturnType<typeof server>, name = 'out', more: { last?: string; maxBytes?: number } = {}) => {
  const out = join(work, name);
  await backUp(out, { send: s.send, pass, wait: async () => {}, ...more });
  return { out, doc: JSON.parse(open(readFileSync(join(out, 'data.wpb')), pass).toString('utf8')) };
};
/** The check as the workflow runs it. */
const check = (dir: string) => {
  const r = spawnSync(process.execPath, ['scripts/backup/check-backup.mjs', dir], { env: { ...process.env, BACKUP_PASSPHRASE: pass }, encoding: 'utf8' });
  return { code: r.status, said: r.stdout + r.stderr };
};
const TWO: Stored = { 'c1/d1-Plaint.pdf': { bytes: 'plaint' }, 'users/u1/d2-Mine.pdf': { bytes: 'mine' } };

describe('documents that could not be copied', () => {
  it('fail the check with a count, and the records are still saved', async () => {
    const { out, doc } = await run(server(TWO, { download: () => new Response('', { status: 500 }) }));
    expect(doc.tables.chambers).toHaveLength(1);
    const { code, said } = check(out);
    expect(code).toBe(1);
    expect(said).toMatch(/documents not copied: 2 \(HTTP 500\)/);
    expect(said).not.toMatch(/Plaint|Mine|u1/);
  });

  it('are tried again when the server is busy', async () => {
    let busy = 2;
    const s = server(TWO, { download: () => (busy-- > 0 ? new Response('', { status: 429 }) : undefined) });
    const { out } = await run(s);
    expect(check(out)).toMatchObject({ code: 0 });
  });

  it('do not lose the records when the connection breaks half way', async () => {
    const broken = () => new Response(new ReadableStream({ start: (c) => c.error(new Error('terminated')) }));
    const { out, doc } = await run(server(TWO, { download: (f) => (f.startsWith('users/') ? broken() : undefined) }));
    expect(doc.files.map((f: { stored: string | null }) => !!f.stored)).toEqual([true, false]);
    expect(check(out).said).toMatch(/documents not copied: 1 \(the connection broke\)/);
  });

  it('past the size cap have a message of their own', async () => {
    const { out } = await run(server(TWO), 'out', { maxBytes: 7 });
    expect(check(out)).toMatchObject({ code: 1, said: expect.stringMatching(/documents not copied: 1 \(over the size cap/) });
  });

  it('and were deleted meanwhile are not missed', async () => {
    const files = structuredClone(TWO);
    const s = server(files, { download: (f) => (f === 'c1/d1-Plaint.pdf' && delete files[f] ? new Response('', { status: 404 }) : undefined) });
    const { out, doc } = await run(s);
    expect(doc.files.map((f: { path: string }) => f.path)).toEqual(['users/u1/d2-Mine.pdf']);
    expect(check(out).code).toBe(0);
    // Still in the list: it is there, and could not be read.
    const stays = await run(server(TWO, { download: () => new Response('', { status: 404 }) }), 'stays');
    expect(check(stays.out).said).toMatch(/documents not copied: 2 \(HTTP 404\)/);
  });
});

describe('the list of documents', () => {
  it('a folder that could not be listed fails the check', async () => {
    for (const status of [400, 404, 500]) {
      const { out } = await run(server(TWO, { list: (p) => (p === 'users/u1' ? new Response('', { status }) : undefined) }), `s${status}`);
      expect(check(out), String(status)).toMatchObject({ code: 1, said: expect.stringMatching(/folders of documents that could not be listed: 1/) });
    }
  });

  it('no storage yet is fine, but an answer that only looks like it is not', async () => {
    const answer = (body: string) => ({ list: () => new Response(body, { status: 400 }), rows: { chamber_data: [{ chamber_id: 'c1', data: {} }] } });
    const none = await run(server({}, answer('{"statusCode":"404","error":"Bucket not found","message":"Bucket not found"}')), 'none');
    expect(check(none.out).code).toBe(0);
    const bad = await run(server({}, answer('{"message":"Invalid request"}')), 'bad');
    expect(check(bad.out).code).toBe(1);
  });

  it('that comes back empty is caught when the records name documents', async () => {
    const { out } = await run(server({}));
    expect(check(out)).toMatchObject({ code: 1, said: expect.stringMatching(/no document was found in storage, but the records name some: 1/) });
    expect(fileProblems({ tables: {}, files: [] })).toEqual([]);
  });
});

describe('documents that did not change since the last backup', () => {
  it('are taken from it, not downloaded again, and each backup is still whole', async () => {
    await run(server(TWO), 'one');
    const files = { ...TWO, 'c1/d1-Plaint.pdf': { bytes: 'PLAINT' }, 'c1/d3-New.pdf': { bytes: 'new' } };
    const second = server(files);
    const { out, doc } = await run(second, 'two', { last: join(work, 'one') });
    expect(second.downloads.sort()).toEqual(['c1/d1-Plaint.pdf', 'c1/d3-New.pdf']);
    rmSync(join(work, 'one'), { recursive: true });
    expect(check(out).code).toBe(0);
    const bytes = Object.fromEntries(doc.files.map((f: { path: string; stored: string }) => [f.path, open(readFileSync(join(out, f.stored)), pass).toString()]));
    expect(bytes).toEqual({ 'c1/d1-Plaint.pdf': 'PLAINT', 'c1/d3-New.pdf': 'new', 'users/u1/d2-Mine.pdf': 'mine' });
  });

  it('are downloaded when the last backup is missing, was made with another passphrase, or is damaged', async () => {
    const all = Object.keys(TWO).sort();
    const from = async (last: string) => {
      const s = server(TWO);
      const { out } = await run(s, `from-${last}`, { last: join(work, last) });
      expect(check(out).code, last).toBe(0);
      return s.downloads.sort();
    };
    expect(await from('nowhere')).toEqual(all);
    mkdirSync(join(work, 'other'));
    writeFileSync(join(work, 'other', 'data.wpb'), seal(Buffer.from('{}'), `${pass} old`));
    expect(await from('other')).toEqual(all);
    await run(server(TWO), 'damaged');
    for (const f of readdirSync(join(work, 'damaged', 'files'))) writeFileSync(join(work, 'damaged', 'files', f), 'x');
    expect(await from('damaged')).toEqual(all);
    expect(existsSync(join(work, 'from-damaged', 'data.wpb'))).toBe(true);
  });
});

describe('the backup workflow', () => {
  const flow = readFileSync('.github/workflows/offsite-backup.yml', 'utf8');

  it('keeps the backup first and checks it after, so a failed check never throws the night away', () => {
    expect(flow.indexOf('actions/upload-artifact@')).toBeGreaterThan(flow.indexOf('offsite-backup.mjs backup-out'));
    expect(flow.indexOf('check-backup.mjs backup-out')).toBeGreaterThan(flow.indexOf('actions/upload-artifact@'));
  });

  it('hands the last backup to the export, with read access only', () => {
    expect(flow).toContain('offsite-backup.mjs backup-out backup-last');
    expect(flow.indexOf('gh run download')).toBeLessThan(flow.indexOf('offsite-backup.mjs backup-out'));
    expect(/permissions:\n((?: {2}.*\n)+)/.exec(flow)![1]).toBe('  contents: read\n  actions: read # to read the last backup\n');
  });
});
