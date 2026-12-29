// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { courts } from '../../src/data/courts';
import { COURT_NAMES } from '../../supabase/functions/_shared/courtNames';
import { formatPkIn, weekdayIn } from '../../src/lib/dates';
import { hearingsOn } from '../../src/lib/repo';
import type { Db } from '../../src/types';
import { addDays, courtsOnDay, courtSummary, dayLabel, dueSlots, pktDay, pktNow, planReminders, reminderNote, runNote, secondsLeftToday, withSent, type CaseLite, type PushRow } from '../../supabase/functions/_shared/pushPlan';

/** A moment given in Pakistan time. */
const pkt = (day: string, hh: number, mm = 7) => new Date(Date.parse(`${day}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+05:00`));

const row = (over: Partial<PushRow> = {}): PushRow => ({
  endpoint: 'https://fcm.googleapis.com/fcm/send/x',
  user_id: 'u1',
  p256dh: 'p',
  auth: 'a',
  lang: 'en',
  evening_hour: 20,
  morning_hour: 7,
  sent: [],
  ...over,
});

describe('court names', () => {
  it('match the app’s court list', () => {
    expect(COURT_NAMES).toEqual(Object.fromEntries(courts.map((c) => [c.id, c.shortName])));
  });
});

describe('Pakistan time', () => {
  it('is UTC+5 and rolls the day at midnight', () => {
    expect(pktNow(new Date('2026-12-11T18:59:00Z'))).toEqual({ day: '2026-12-11', hour: 23 });
    expect(pktNow(new Date('2026-12-11T19:00:00Z'))).toEqual({ day: '2026-12-12', hour: 0 });
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('reads hearing dates as Pakistan days', () => {
    expect(pktDay('2026-12-14')).toBe('2026-12-14');
    expect(pktDay('2026-12-13T19:30:00.000Z')).toBe('2026-12-14'); // 00:30 on the 14th in Pakistan
    expect(pktDay('2026-12-14T04:00:00.000Z')).toBe('2026-12-14');
    expect(pktDay('nonsense')).toBe('');
    expect(pktDay(undefined)).toBe('');
    // The last date there is: five hours later there is none.
    expect(pktDay('+275760-09-13T00:00:00.000Z')).toBe('');
    for (const odd of [{ toString: 1, valueOf: 1 }, ['2026-12-14'], 20261214, null]) expect(pktDay(odd)).toBe('');
  });

  it('counts the seconds left in the day', () => {
    expect(secondsLeftToday(pkt('2026-12-13', 20, 0))).toBe(4 * 3600);
    expect(secondsLeftToday(pkt('2026-12-13', 0, 0))).toBe(86400);
    expect(secondsLeftToday(new Date('2026-12-13T18:59:59.900Z'))).toBe(1);
  });
});

describe('when reminders are due', () => {
  it('evening: from the chosen hour until midnight, for tomorrow', () => {
    expect(dueSlots(row(), pkt('2026-12-13', 19, 55))).toEqual([]);
    expect(dueSlots(row(), pkt('2026-12-13', 20))).toEqual([{ slot: 'eve', day: '2026-12-14', key: '2026-12-14:eve' }]);
    expect(dueSlots(row(), pkt('2026-12-13', 23, 37))).toEqual([{ slot: 'eve', day: '2026-12-14', key: '2026-12-14:eve' }]);
  });

  it('morning: from the chosen hour until noon, for today', () => {
    expect(dueSlots(row(), pkt('2026-12-14', 6, 37))).toEqual([]);
    expect(dueSlots(row(), pkt('2026-12-14', 7))).toEqual([{ slot: 'morn', day: '2026-12-14', key: '2026-12-14:morn' }]);
    expect(dueSlots(row(), pkt('2026-12-14', 12, 7))).toEqual([]);
  });

  it('nothing at night or in the afternoon, and nothing already sent', () => {
    expect(dueSlots(row(), pkt('2026-12-14', 2))).toEqual([]);
    expect(dueSlots(row(), pkt('2026-12-14', 15))).toEqual([]);
    expect(dueSlots(row({ sent: ['2026-12-14:eve'] }), pkt('2026-12-13', 21))).toEqual([]);
  });

  it('follows the person’s own hours', () => {
    expect(dueSlots(row({ evening_hour: 22 }), pkt('2026-12-13', 21))).toEqual([]);
    expect(dueSlots(row({ morning_hour: 9 }), pkt('2026-12-14', 8))).toEqual([]);
    expect(dueSlots(row({ morning_hour: 9 }), pkt('2026-12-14', 9))).toHaveLength(1);
  });
});

describe('which hearings', () => {
  const cases = [
    { courtId: 'lhc', nextHearing: '2026-12-14T04:00:00.000Z' },
    { courtId: 'lhc', nextHearing: '2026-12-14' },
    { courtId: 'shc', nextHearing: '2026-12-20T04:00:00.000Z', hearings: [{ date: '2026-12-14T05:00:00.000Z' }] },
    { courtId: 'ihc', nextHearing: '2026-12-15T04:00:00.000Z' },
    { courtId: 'phc' },
    null as unknown as { courtId: string },
  ];

  it('counts a case once, by its next date or a hearing recorded that day', () => {
    expect(courtsOnDay(cases, '2026-12-14', '2026-12-13')).toEqual(['lhc', 'lhc', 'shc']);
    expect(courtsOnDay(cases, '2026-12-16', '2026-12-13')).toEqual([]);
  });

  it('leaves out a closed case that still carries a next date, as the app does', async () => {
    const day = '2026-12-14';
    const closed = { courtId: 'lhc', status: 'disposed', nextHearing: day, hearings: [] as { date: string }[] };
    const all = [
      closed,
      { ...closed, status: 'decided', hearings: [{ date: '2026-12-01' }] },
      { ...closed, courtId: 'shc', status: 'decided', hearings: [{ date: day }] }, // written up for that day
      { ...closed, courtId: 'ihc', status: 'adjourned' },
    ];
    // The evening before, then that morning.
    for (const [today, expected] of [['2026-12-13', ['ihc']], [day, ['shc', 'ihc']]] as const) {
      expect(courtsOnDay(all, day, today)).toEqual(expected);
      vi.useFakeTimers({ now: pkt(today, 9), toFake: ['Date'] });
      try {
        const rows = await hearingsOn(day, { cases: all, courts, causeList: [] } as unknown as Db);
        expect(rows.map((r) => r.court.id).sort()).toEqual([...expected].sort());
      } finally {
        vi.useRealTimers();
      }
    }
  });

  it('summarises by court, biggest first', () => {
    expect(courtSummary(['shc', 'lhc', 'lhc'], COURT_NAMES)).toBe('LHC ×2 · SHC');
    expect(courtSummary(['dc-x'], COURT_NAMES)).toBe('DC-X');
    expect(courtSummary(['sc', 'lhc', 'ihc', 'shc', 'phc'], COURT_NAMES)).toBe('IHC · LHC · PHC · SC …');
    expect(courtSummary(['constructor', 'lhc'], COURT_NAMES)).toBe('CONSTRUCTOR · LHC');
  });
});

describe('the message', () => {
  it('English and Urdu, singular and plural, no client or case names', () => {
    expect(reminderNote('en', { slot: 'eve', day: '2026-12-14' }, ['lhc', 'lhc', 'shc'], COURT_NAMES)).toEqual({
      title: 'Mon 14 Dec: 3 hearings',
      body: 'LHC ×2 · SHC — open Wakeel Pro for the list.',
      tag: 'hearings-2026-12-14',
      url: '/app/cause-list/',
    });
    expect(reminderNote('en', { slot: 'morn', day: '2026-12-14' }, ['shc'], COURT_NAMES).title).toBe('Today, Mon 14 Dec: 1 hearing');
    expect(reminderNote('ur', { slot: 'eve', day: '2026-12-14' }, ['lhc', 'shc'], COURT_NAMES).title).toBe('پیر 14 دسمبر: 2 پیشیاں');
    expect(reminderNote('ur', { slot: 'morn', day: '2026-12-14' }, ['lhc'], COURT_NAMES)).toMatchObject({ title: 'آج، پیر 14 دسمبر: 1 پیشی', url: '/app/today/' });
  });

  it('names days and months as the app does', () => {
    for (let i = 0; i < 366; i += 5) {
      const day = addDays('2026-12-27', i);
      const date = (lang: 'en' | 'ur') => formatPkIn(day, lang).replace(/ \d{4}$/, '');
      expect(dayLabel(day, 'en')).toBe(`${weekdayIn(day, 'en').slice(0, 3)} ${date('en')}`);
      expect(dayLabel(day, 'ur')).toBe(`${weekdayIn(day, 'ur')} ${date('ur')}`);
    }
  });
});

describe('planning a run', () => {
  const byUser: Record<string, { courtId: string; nextHearing: string }[]> = {
    u1: [{ courtId: 'lhc', nextHearing: '2026-12-14' }],
    u2: [],
  };
  const rows = [row(), row({ endpoint: 'https://e/2', user_id: 'u2' }), row({ endpoint: 'https://e/3', lang: 'ur', sent: ['2026-12-14:eve'] })];

  it('sends only where there are hearings and it was not sent yet', () => {
    const plan = planReminders(rows, (u) => byUser[u] ?? [], COURT_NAMES, pkt('2026-12-13', 20, 37));
    expect(plan.map((p) => [p.row.endpoint, p.due.key, p.note.title])).toEqual([['https://fcm.googleapis.com/fcm/send/x', '2026-12-14:eve', 'Mon 14 Dec: 1 hearing']]);
  });

  it('one person whose data cannot be read is left out and named; everyone else is still told', () => {
    const three = ['u0', 'u1', 'u2'].map((u) => row({ endpoint: `https://e/${u}`, user_id: u }));
    const skipped: string[] = [];
    const casesFor = (u: string): CaseLite[] => {
      if (u === 'u0') throw new TypeError('unreadable');
      return u === 'u1' ? byUser.u1 : [{ nextHearing: '+275760-09-13T00:00:00.000Z' }, { nextHearing: '2026-12-14', courtId: { toString: 1, valueOf: 1 } as unknown as string }];
    };
    const plan = planReminders(three, casesFor, COURT_NAMES, pkt('2026-12-13', 20), (u) => skipped.push(u));
    expect(plan.map((p) => [p.row.user_id, p.note.title])).toEqual([['u1', 'Mon 14 Dec: 1 hearing'], ['u2', 'Mon 14 Dec: 1 hearing']]);
    expect(skipped).toEqual(['u0']);
  });

  it('sums up a run for the operator', () => {
    const fine = { phones: 9, due: 3, sent: 3, gone: 0, failed: 0, skipped: [], problems: [] };
    expect(runNote(fine)).toEqual({ good: true, note: '' });
    expect(runNote({ ...fine, sent: 2, failed: 1, skipped: ['u7'] })).toEqual({
      good: true,
      note: '1 of 3 reminders could not be delivered. Saved cases could not be read for 1: u7.',
    });
    expect(runNote({ ...fine, sent: 0, failed: 3 }).good).toBe(false);
    expect(runNote({ ...fine, problems: ['members: no answer'] })).toEqual({ good: false, note: 'members: no answer' });
  });

  it('keeps the last 20 sent keys, newest last, without duplicates', () => {
    const many = Array.from({ length: 25 }, (_, i) => `k${i}`);
    const next = withSent(many, 'k3');
    expect(next).toHaveLength(20);
    expect(next.at(-1)).toBe('k3');
    expect(next.filter((k) => k === 'k3')).toHaveLength(1);
  });
});

describe('only browser push services are accepted', () => {
  it('accepts Chrome, Edge, Firefox and Safari addresses', async () => {
    const { isPushService } = await import('../../supabase/functions/_shared/pushPlan');
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc:APA91b',
      'https://updates.push.services.mozilla.com/wpush/v2/gAAAA',
      'https://web.push.apple.com/QGuQyavXutnMH',
      'https://wns2-par02p.notify.windows.com/w/?token=BQYAAAD',
    ])
      expect(isPushService(ok), ok).toBe(true);
  });

  it('refuses anything else, including look-alikes', async () => {
    const { isPushService } = await import('../../supabase/functions/_shared/pushPlan');
    for (const bad of [
      'https://example.com/push',
      'http://fcm.googleapis.com/fcm/send/x',
      'https://fcm.googleapis.com.evil.com/x',
      'https://evilfcm.googleapis.com.example/x',
      'https://notfcm-googleapis.com/x',
      'https://fcm.googleapis.com:8443/x',
      'https://user:pw@fcm.googleapis.com/x',
      'not a url',
    ])
      expect(isPushService(bad), bad).toBe(false);
  });

  it('the database allows the same services', async () => {
    const { PUSH_HOSTS } = await import('../../supabase/functions/_shared/pushPlan');
    const sql = readFileSync('supabase/push.sql', 'utf8');
    const alt = /\(\[a-z0-9-\]\+\\\.\)\*\(([^)]+)\)\//.exec(sql)![1];
    expect(alt.split('|').map((h) => h.replace(/\\\./g, '.')).sort()).toEqual([...PUSH_HOSTS].sort());
  });
});
