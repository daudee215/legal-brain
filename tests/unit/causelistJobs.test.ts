// @vitest-environment node
/** The cause-list jobs as a whole: what is published, and what is said, when a court fails or answers only in part. */
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchFcc } from '../../scripts/causelists/adapters/fcc.mjs';
import { fetchLhc } from '../../scripts/causelists/adapters/pakistan-only.mjs';
import { fetchPhc } from '../../scripts/causelists/adapters/phc.mjs';
import { fetchSc } from '../../scripts/causelists/adapters/sc.mjs';
import { fetchShc } from '../../scripts/causelists/adapters/shc.mjs';
import { districtDay, fetchSindhDistrict } from '../../scripts/causelists/adapters/sindh-district.mjs';
import { problemWith, run } from '../../scripts/causelists/fetch.mjs';
import { mergeChecks, mergeFrom, noteCheck, pruneAndIndex, readChecks, writeDay } from '../../scripts/causelists/lib/output.mjs';
import { restore } from '../../scripts/causelists/restore.mjs';

vi.mock('../../scripts/causelists/lib/common.mjs', async (original) => ({ ...(await original<object>()), sleep: async () => {} }));

const dir = () => mkdtempSync(join(tmpdir(), 'cljobs-'));
const json = (...path: string[]) => JSON.parse(readFileSync(join(...path), 'utf8'));
const fx = (f: string) => readFileSync(join('tests/fixtures/causelists', f), 'utf8');

/** Stands in for the courts' sites: `answer` returns the page, or throws like a time-out. robots.txt is always missing. */
function courts(answer: (url: URL, body: string) => string | Promise<string>) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (input: string, init: { body?: string } = {}) => {
    const url = new URL(input);
    if (url.pathname === '/robots.txt') return new Response('', { status: 404 });
    asked.push(input);
    return new Response(await answer(url, String(init.body ?? '')));
  });
  return asked;
}

const EMPTY_DAY = "<div> Total Cases <b>(0)</b></div>";
const NOW = new Date('2026-12-28T10:00:00Z'); // Monday, 3 pm in Pakistan

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('Lahore High Court: a seat that does not answer', () => {
  const lahore = fx('lhc-2026-11-27.html').replaceAll('27-11-2026', '28-12-2026');
  const page = (url: URL) =>
    !url.pathname.includes('regular') ? EMPTY_DAY : url.searchParams.get('location') === 'ucrijaz' ? lahore : url.searchParams.get('location') === 'Mulriaz' ? fx('lhc-multan-2026-12-28.html') : EMPTY_DAY;

  it('is asked once more, and is complete when it answers then', async () => {
    let failures = 0;
    courts((url) => {
      if (url.searchParams.get('location') === 'Mulriaz' && failures++ === 0) throw new Error('timed out');
      return page(url);
    });
    const list = await fetchLhc('2026-12-28');
    expect(list?.missing).toEqual([]);
    expect(list?.entries).toHaveLength(12);
  });

  it('is named as missing when it still does not answer', async () => {
    courts((url) => {
      if (url.searchParams.get('location') === 'Mulriaz') throw new Error('timed out');
      return page(url);
    });
    const list = await fetchLhc('2026-12-28');
    expect(list?.missing).toEqual(['Multan']);
    expect(list?.entries).toHaveLength(3);
  });

  it('is a failure, not "no list", when no seat could be read; an empty day is "no list"', async () => {
    const asked = courts(() => {
      throw new Error('timed out');
    });
    await expect(fetchLhc('2026-12-28')).rejects.toThrow(/Lahore.*Multan.*timed out/);
    expect(asked).toHaveLength(12); // the whole site is down: not asked everything twice
    courts(() => EMPTY_DAY);
    expect(await fetchLhc('2026-12-28')).toBeNull();
    courts((url) => (url.pathname.includes('regular') ? '<div>Total Cases <b>(84)</b></div><p>a new layout</p>' : EMPTY_DAY));
    await expect(fetchLhc('2026-12-28')).rejects.toThrow(/could not be read/);
  });

  it('reads the urgent list as soon as it is out, for the day printed on it', async () => {
    const urgent = lahore.replaceAll('28-12-2026', '29-12-2026');
    courts((url) => (url.pathname.includes('urgent') && url.searchParams.get('location') === 'ucrijaz' ? urgent : EMPTY_DAY));
    expect((await fetchLhc('2026-12-29'))?.entries).toHaveLength(3);
    expect(await fetchLhc('2026-12-28')).toBeNull();
  });
});

describe('Karachi and Peshawar', () => {
  it('names the courtrooms that could not be read', async () => {
    const list = fx('sindh-district-2026-11-30.html').replaceAll('30-Nov-2026', '28-Dec-2026');
    courts((url, body) => {
      if (url.pathname.startsWith('/loadCourts')) return JSON.stringify([{ courtcode: '1', court_name: 'District &amp; Sessions Judge, Karachi (South)' }, { courtcode: '2', court_name: 'Second Court' }]);
      if (!body) return '<input name="_token" value="t">';
      if (body.includes('court=2')) throw new Error('timed out');
      return list;
    });
    const got = await fetchSindhDistrict('2026-12-28', 'karachi-south-district');
    expect(got?.missing).toEqual(['Second Court']);
    expect(got?.entries).toHaveLength(15);
  });

  it('takes a Karachi courtroom as empty only when its page says so', async () => {
    const head = (date: string) => `<h3>IN THE COURT OF Second Court <br>DAILY LIST (<b>${date})</b></h3>`;
    const day = (answer: string) => {
      courts((url, body) => (url.pathname.startsWith('/loadCourts') ? JSON.stringify([{ courtcode: '2', court_name: 'Second Court' }]) : body ? answer : '<input name="_token" value="t">'));
      return fetchSindhDistrict('2026-12-28', 'karachi-south-district');
    };
    expect(await day(head('28-Dec-2026'))).toBeNull();
    await expect(day(head(''))).rejects.toThrow('1 of 1 courtrooms could not be read'); // the empty form came back
    await expect(day(`${head('28-Dec-2026')}<table><tr><td>Suit 1/2026</td></tr></table>`)).rejects.toThrow('could not be read'); // a new table
  });

  it('takes "no list" only from the court\'s own words', async () => {
    courts(() => '<p>There is no causelist uploaded for the selected date</p>');
    expect(await fetchPhc('2026-12-28')).toBeNull();
    courts(() => '<p>Our new website</p>');
    await expect(fetchPhc('2026-12-28')).rejects.toThrow();
  });
});

describe('a page that cannot be read is a failure, not "no list"', () => {
  it('Supreme Court: a page without any list, against one whose lists are for other days', async () => {
    let page = '<p>Under maintenance</p>';
    courts(() => page);
    await expect(fetchSc('2026-12-28')).rejects.toThrow('no list could be found');
    page = fx('sc-causelist-page.html');
    expect(await fetchSc('2026-12-28')).toBeNull();
  });

  it('Constitutional Court: an answer without items, or with titles that cannot be read', async () => {
    let answer: object = { data: [] };
    courts(() => JSON.stringify(answer));
    await expect(fetchFcc('2026-12-28')).rejects.toThrow('could not be read');
    answer = { items: [{ body: { heading: 'FINAL_CAUSE_LIST_NO. 50 (28.12.2026)' } }] };
    await expect(fetchFcc('2026-12-28')).rejects.toThrow('could not be read');
    answer = JSON.parse(fx('fcc-listing-2026-11-28.json'));
    expect(await fetchFcc('2026-12-28')).toBeNull();
  });

  it('Sindh High Court: a bot challenge or a failed lookup, against a seat with nothing listed', async () => {
    const opts = { advocate: 'TEST-1', seats: ['khi', 'suk'] };
    const one = JSON.stringify({ results: [{ id: '7', text: 'Advocate X' }] });
    let page = (url: URL) => (url.search.includes('search-advocate') ? one : '<p>No record</p>');
    courts((url) => page(url));
    expect(await fetchShc('2026-12-28', opts)).toBeNull();
    page = () => 'Just a moment...';
    await expect(fetchShc('2026-12-28', opts)).rejects.toThrow('could not be read');
    page = (url) => (url.search.includes('search-advocate') ? one : 'Just a moment...');
    await expect(fetchShc('2026-12-28', opts)).rejects.toThrow('could not be read');
    page = () => {
      throw new Error('timed out');
    };
    await expect(fetchShc('2026-12-28', opts)).rejects.toThrow('could not be read');
    // What the first seat had is kept when the second one stops us.
    page = (url) =>
      url.search.includes('search-advocate') ? one : url.pathname.startsWith('/khi') ? '<table><tr><th>Case No</th></tr><tr><td>C.P. 12/2026</td></tr></table>' : 'Just a moment...';
    expect((await fetchShc('2026-12-28', opts))?.entries).toEqual([{ caseNo: 'C.P. 12/2026' }]);
  });
});

describe('a list fetched only in part', () => {
  const row = (caseNo: string, bench: string, srNo = 1) => ({ caseNo, bench, srNo });
  const full = { source: 's', entries: [row('Writ Petition 1/2026', 'Mr. Justice A'), row('Crl. Misc. 5-B/2026', 'Mr. Justice B (Multan)', 7), row('Crl. Misc. 6-B/2026', 'Mr. Justice B (Multan)', 8)] };
  const evening = new Date('2026-12-27T14:00:00Z');
  const morning = new Date('2026-12-28T02:00:00Z');

  it('keeps the rows of the missing seat from the list before, with the time they were read', () => {
    const out = dir();
    const pk = dir();
    writeDay(out, 'lhc', '2026-12-28', full, evening);
    writeDay(pk, 'lhc', '2026-12-28', { source: 's', entries: [row('Writ Petition 2/2026', 'Mr. Justice A'), row('Crl. Misc. 6-B/2026', 'Mr. Justice B (Multan)', 9)], missing: ['Multan'] }, morning);
    expect(mergeFrom(pk, out)).toBe(1);
    const day = json(out, 'lhc', '2026-12-28.json');
    expect(day.missing).toEqual(['Multan']);
    expect(day.fetchedAt).toBe(morning.toISOString());
    // Lahore's own list is the new one; of Multan's, only the row the new fetch did not bring is kept.
    expect(day.entries).toEqual([
      row('Writ Petition 2/2026', 'Mr. Justice A'),
      row('Crl. Misc. 6-B/2026', 'Mr. Justice B (Multan)', 9),
      { ...row('Crl. Misc. 5-B/2026', 'Mr. Justice B (Multan)', 7), fetchedAt: evening.toISOString() },
    ]);
    expect(pruneAndIndex(out, '2026-12-24').files[0]).toMatchObject({ count: 3, missing: ['Multan'] });
  });

  it('is replaced by the next full one, however short that is', () => {
    const out = dir();
    writeDay(out, 'lhc', '2026-12-28', { ...full, missing: ['Multan'] }, evening);
    writeDay(out, 'lhc', '2026-12-28', { source: 's', entries: [row('Writ Petition 2/2026', 'Mr. Justice A')], missing: [] }, morning);
    const day = json(out, 'lhc', '2026-12-28.json');
    expect(day.entries).toHaveLength(1);
    expect(day.missing).toBeUndefined();
  });

  it('works by courtroom in Karachi', () => {
    const out = dir();
    writeDay(out, 'karachi-south-district', '2026-12-28', { source: 's', entries: [row('Civil Suit 1/2026', 'First Court'), row('Civil Suit 2/2026', 'Second Court')] }, evening);
    writeDay(out, 'karachi-south-district', '2026-12-28', { source: 's', entries: [row('Civil Suit 3/2026', 'First Court')], missing: ['Second Court'] }, morning);
    expect(json(out, 'karachi-south-district', '2026-12-28.json').entries.map((e: { caseNo: string }) => e.caseNo)).toEqual(['Civil Suit 3/2026', 'Civil Suit 2/2026']);
  });
});

describe('what the last tries brought', () => {
  const ihc = ['--courts', 'ihc', '--dates', '2026-12-28'];

  it('tells a failed fetch from a court that has no list', async () => {
    const out = dir();
    courts(() => '{"d":"\\"empty\\""}');
    await run([...ihc, '--out', out]);
    expect(json(out, 'index.json').checks).toEqual([{ court: 'ihc', date: '2026-12-28', at: NOW.toISOString(), result: 'none' }]);

    courts(() => {
      throw new Error('timed out');
    });
    await run([...ihc, '--out', out]);
    expect(json(out, 'index.json').checks).toEqual([{ court: 'ihc', date: '2026-12-28', at: NOW.toISOString(), result: 'failed', reason: 'timed out', fails: 1 }]);

    courts(() => JSON.stringify({ d: JSON.stringify([{ CASE_NUMBER: 5490, CASEYEAR: 2026 }]) }));
    await run([...ihc, '--out', out]);
    expect(json(out, 'index.json').checks[0]).toMatchObject({ result: 'failed', reason: expect.stringMatching(/no row could be read/), fails: 2 });

    courts(() => fx('ihc-2026-11-24.json'));
    await run([...ihc, '--out', out]);
    expect(json(out, 'index.json').checks).toEqual([{ court: 'ihc', date: '2026-12-28', at: NOW.toISOString(), result: 'ok' }]);
  });

  it('hands a court that failed twice running to the workflow, once', async () => {
    const out = dir();
    const output = join(dir(), 'output.txt');
    vi.stubEnv('GITHUB_OUTPUT', output);
    courts(() => {
      throw new Error('timed\nout');
    });
    await run([...ihc, '--out', out, '--tell']);
    expect(existsSync(output)).toBe(false);
    await run([...ihc, '--out', out]); // a push: counted, but not the one that tells
    expect(existsSync(output)).toBe(false);
    await run([...ihc, '--out', out, '--tell']);
    await run([...ihc, '--out', out, '--tell']);
    expect(readFileSync(output, 'utf8')).toBe('problems=ihc 2026-12-28: timed out\n');
  });

  it('notices when the Pakistan PC has not asked its courts for two days', async () => {
    const out = dir();
    const pk = dir();
    const asked = (at: string) => pruneAndIndex(pk, '2026-12-01', new Date(at), noteCheck([], { court: 'lhc', date: '2026-12-28', at, result: 'ok' }));
    const lhc = () => json(out, 'index.json').checks.find((c: { court: string; date: string }) => c.court === 'lhc' && c.date === '2026-12-28');
    courts(() => '{"d":"\\"empty\\""}');
    asked('2026-12-27T16:00:00Z');
    await run([...ihc, '--out', out, '--merge-from', pk]);
    expect(lhc()).toMatchObject({ result: 'ok' });
    vi.setSystemTime(new Date('2026-12-29T17:00:00Z'));
    await run([...ihc, '--out', out, '--merge-from', pk]);
    expect(lhc()).toMatchObject({ result: 'failed', reason: 'not asked since 2026-12-27', at: '2026-12-27T16:00:00Z' });
    asked('2026-12-29T16:30:00Z');
    await run([...ihc, '--out', out, '--merge-from', pk]);
    expect(lhc()).toEqual({ court: 'lhc', date: '2026-12-28', at: '2026-12-29T16:30:00Z', result: 'ok' });
  });

  it('counts another job\'s try only once', () => {
    const failed = { court: 'lhc', date: '2026-12-28', at: '2026-12-28T08:00:00Z', result: 'failed', reason: 'x', fails: 1 };
    const once = mergeChecks([], [failed]);
    expect(mergeChecks(once, [failed])).toEqual(once);
    expect(mergeChecks(once, [{ ...failed, at: '2026-12-28T13:00:00Z' }])[0].fails).toBe(2);
    expect(mergeChecks(once, [{ court: 'lhc', date: '2026-12-28', at: '2026-12-28T13:00:00Z', result: 'none' }])).toEqual([{ court: 'lhc', date: '2026-12-28', at: '2026-12-28T13:00:00Z', result: 'none' }]);
  });

  it('says so when a seat\'s case numbers cannot be read', () => {
    const rows = (n: number, caseNo: string, bench: string) => Array.from({ length: n }, () => ({ caseNo, bench }));
    const lahore = rows(500, 'Writ Petition 1/2026', 'Mr. Justice A');
    expect(problemWith({ court: 'lhc', entries: [...lahore, ...rows(20, 'Crl. Misc. 5-B/2026', 'Mr. Justice B (Bahawalpur)')] })).toBeUndefined();
    expect(problemWith({ court: 'lhc', entries: [...lahore, ...rows(20, '[5-B-26]', 'Mr. Justice B (Bahawalpur)')] })).toMatch(/20 of 20 case numbers at Bahawalpur/);
    expect(problemWith({ court: 'lhc', entries: [...lahore, ...rows(20, 'C.M. 1 in Writ Petition 5 (C.M. filed 2026)', 'Mr. Justice A')] })).toBeUndefined();
    expect(problemWith({ court: 'lhc', entries: lahore, missing: ['Multan'] })).toBe('could not be read: Multan');
  });
});

describe('a run that is cut short', () => {
  it('has already written an index of what was restored', async () => {
    const out = dir();
    writeDay(out, 'lhc', '2026-12-28', { source: 's', entries: [{ caseNo: 'Writ Petition 1/2026' }] }, NOW);
    let index;
    courts(() => {
      index = existsSync(join(out, 'index.json')) && json(out, 'index.json'); // as it is while the court is still being asked
      throw new Error('timed out');
    });
    await run(['--courts', 'ihc', '--dates', '2026-12-28', '--out', out]);
    expect(index).toMatchObject({ files: [{ court: 'lhc', date: '2026-12-28' }] });
  });

  it('starts no more courts when its time is up', async () => {
    const out = dir();
    const asked = courts(() => {
      vi.setSystemTime(new Date(Date.now() + 11 * 60_000));
      throw new Error('timed out');
    });
    await run(['--courts', 'ihc,ict-east', '--dates', '2026-12-28', '--out', out]);
    expect(asked).toHaveLength(1);
    expect(json(out, 'index.json').checks.map((c: { court: string; reason: string }) => [c.court, c.reason])).toEqual([['ict-east', 'no time left in this run'], ['ihc', 'timed out']]);
  });
});

describe('restoring what the live site has', () => {
  const day = { court: 'ihc', date: '2026-12-28', fetchedAt: '2026-12-27T14:00:00Z', source: 's', entries: [{ caseNo: 'W.P. 1/2026' }] };
  const index = { generatedAt: 'x', files: [{ court: 'ihc', date: '2026-12-28', path: 'ihc/2026-12-28.json' }, { court: 'phc', date: '2026-12-28', path: 'phc/2026-12-28.json' }], checks: [{ court: 'ihc', date: '2026-12-28', at: 'x', result: 'ok' }] };

  it('tries again when the index does not come, and keeps it on disk with the files that did', async () => {
    const out = dir();
    let tries = 0;
    courts((url) => {
      if (url.pathname.endsWith('index.json')) {
        if (++tries < 3) throw new Error('timed out');
        return JSON.stringify(index);
      }
      if (url.pathname.includes('phc')) throw new Error('timed out');
      return JSON.stringify(day);
    });
    expect(await restore('https://example.test', out)).toBe(1);
    expect(json(out, 'ihc', '2026-12-28.json')).toEqual(day);
    expect(json(out, 'index.json').files).toEqual([index.files[0]]);
    expect(readChecks(out)).toEqual(index.checks);
  });

  it('starts empty when there is no index at all', async () => {
    const out = dir();
    courts(() => {
      throw new Error('HTTP 404');
    });
    expect(await restore('https://example.test', out)).toBe(0);
    expect(existsSync(join(out, 'index.json'))).toBe(false);
  });
});

describe('the GitHub workflows', () => {
  const flow = (name: string) => readFileSync(join('.github/workflows', `${name}.yml`), 'utf8');
  const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
  const crons = (text: string) => [...text.matchAll(/^\s*- cron: '([^']+)'/gm)].map((m) => m[1]);
  /** One step of a job, from its first line to the next step. */
  const step = (text: string, start: string) => text.slice(text.indexOf(start)).split(/\n {6}- |\n {2}\S/)[0];

  it('publish only a commit that passed its tests', () => {
    const deploy = flow('deploy');
    const choose = step(deploy, '- name: Choose the commit to publish');
    expect(choose).toContain('--status success');
    expect(choose).toContain('for event in push workflow_dispatch'); // a refresh does not run the tests, so its success proves nothing
    expect(step(deploy, '- uses: actions/checkout@')).toContain('ref: ${{ steps.commit.outputs.sha }}');
    expect(step(deploy, '- run: npm test')).toContain("if: steps.commit.outputs.tested != 'true'");
    expect(step(flow('e2e'), '- run: npm test')).toContain("github.event_name == 'pull_request'");
  });

  it('let only new code stop a deploy, and keep a run that will be skipped out of the queue', () => {
    const deploy = flow('deploy');
    expect(/cancel-in-progress: (.*)/.exec(deploy)?.[1]).toBe("${{ github.event_name == 'push' || github.event_name == 'workflow_dispatch' }}");
    const willRun = squash(/ {4}if: >-\n([\s\S]*?)\n {4}runs-on/.exec(deploy)![1]);
    const group = squash(/ {2}group: >-\n([\s\S]*?)\n {2}cancel-in-progress/.exec(deploy)![1]);
    expect(group).toBe(`\${{ (${willRun}) && 'pages' || format('pages-skipped-{0}', github.run_id) }}`);
  });

  it('turn a refresh red, never a push, when a court could not be fetched', () => {
    const deploy = flow('deploy');
    expect(step(deploy, '- name: Fetch cause lists')).toContain("${{ env.DATA_ONLY == 'true' && '--tell' || '' }}");
    expect(deploy).toContain('list_problems: ${{ steps.lists.outputs.problems }}');
  });

  it('ask Karachi for today in the morning runs and for the next court day in the evening runs', () => {
    const text = flow('causelists-sindh-district');
    const today = JSON.parse(/DAY: .*fromJSON\('(\[[^']*\])'\), github\.event\.schedule\) && 'today'\) \|\| 'next'/.exec(text)![1]) as string[];
    const all = crons(text);
    expect(all.filter((c) => today.includes(c))).toHaveLength(today.length);
    // Started on time or six hours late, every slot must fetch the morning it is meant for (Wednesday 23 Dec 2026).
    for (const cron of all) {
      const [minute, hour] = cron.split(' ').map(Number);
      const start = Date.UTC(2026, 11, hour < 2 ? 23 : 22, hour, minute);
      for (const late of [0, 6]) expect(districtDay(today.includes(cron) ? 'today' : 'next', new Date(start + late * 3_600_000)), `${cron}, ${late} h late`).toBe('2026-12-23');
    }
  });

  it('have a slot that is on time for the evening and the morning when GitHub is six hours late, and when it is not', () => {
    const pkt = (cron: string, late: number) => (Number(cron.split(' ')[1]) + 5 + late) % 24;
    for (const name of ['causelists-pk', 'causelists-sindh-district', 'deploy'])
      for (const late of [0, 6]) {
        const hours = crons(flow(name)).map((c) => pkt(c, late));
        expect(hours.some((h) => h >= 18 && h <= 22), `${name}: evening, ${late} h late`).toBe(true);
        expect(hours.some((h) => h >= 5 && h <= 8), `${name}: morning, ${late} h late`).toBe(true);
      }
  });
});
