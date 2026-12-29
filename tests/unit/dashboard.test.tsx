import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AttentionCard, CaseBreakdown, FeesCard, pickNextUp, TodayHearings, WelcomeHero } from '../../src/components/dashboard/widgets';
import { LanguageProvider } from '../../src/lib/i18n';
import { setScreenDateLang, todayKey, weekdayIn } from '../../src/lib/dates';
import type { Case, CaseStats } from '../../src/types';

const zero: CaseStats = { total: 0, byStatus: { pending: 0, adjourned: 0, reserved: 0, decided: 0, disposed: 0 }, byCategory: {}, byCourt: {} };

describe('dashboard widgets with no data', () => {
  it('TodayHearings shows an empty state', () => {
    render(<TodayHearings rows={[]} />);
    expect(screen.getByText(/no hearings today/i)).toBeInTheDocument();
  });
  it('WelcomeHero handles zero hearings without undefined', () => {
    const { container } = render(<WelcomeHero name="Ayesha Khan" todayCount={0} weekCount={0} />);
    expect(container.textContent).toMatch(/no hearings today/i);
    expect(container.textContent).not.toContain('undefined');
  });
  it('WelcomeHero names the weekday in Urdu when the app is in Urdu', () => {
    const { container } = render(<LanguageProvider initialLang="ur"><WelcomeHero name="Ayesha Khan" todayCount={0} weekCount={0} /></LanguageProvider>);
    expect(container.textContent).toContain(weekdayIn(todayKey(), 'ur'));
    expect(container.textContent).not.toMatch(/day ·/);
    setScreenDateLang('en');
  });
  it('CaseBreakdown shows an empty state for zero cases', () => {
    render(<CaseBreakdown stats={zero} courts={[]} />);
    expect(screen.getByText(/no cases yet/i)).toBeInTheDocument();
  });
});

const kase = (id: string, nextHearing?: string, more: Partial<Case> = {}) => ({ id, title: `Case ${id}`, status: 'pending', hearings: [], assignedTo: [], courtId: 'lhc', nextHearing, ...more }) as unknown as Case;

describe('Next up', () => {
  const at = (iso: string) => Date.parse(iso);
  const today9 = kase('a', '2026-12-28T09:00:00+05:00');
  const today11 = kase('b', '2026-12-28T11:00:00+05:00');
  const tomorrow = kase('c', '2026-12-29T09:00:00+05:00');

  it('is the next hearing still ahead today', () => {
    expect(pickNextUp([today9, today11, tomorrow], at('2026-12-28T10:00:00+05:00'))?.id).toBe('b');
  });
  it('is one of today’s without an outcome when every time has passed, then the next day', () => {
    const now = at('2026-12-28T13:00:00+05:00');
    expect(pickNextUp([today9, today11, tomorrow], now)?.id).toBe('a');
    const done = { hearings: [{ date: '2026-12-28T09:00:00+05:00', proceedings: 'Adjourned' }] };
    expect(pickNextUp([{ ...today9, ...done }, today11, tomorrow], now)?.id).toBe('b');
    expect(pickNextUp([{ ...today9, ...done }, { ...today11, ...done }, tomorrow], now)?.id).toBe('c');
    expect(pickNextUp([{ ...today9, ...done }], now)).toBeUndefined();
  });

  describe('says how far off it is in calendar days', () => {
    beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2026-12-28T18:00:00+05:00')));
    afterEach(() => void vi.useRealTimers());
    it.each([
      ['2026-12-29T09:00:00+05:00', 'Tomorrow'],
      ['2026-12-30T09:00:00+05:00', 'In 2 days'],
      ['2026-12-28T20:15:00+05:00', 'In 2h 15m'],
    ])('%s is %s', async (when, label) => {
      render(<WelcomeHero name="Ayesha Khan" todayCount={0} weekCount={1} next={{ case: kase('n', when), court: undefined } as never} />);
      expect(await screen.findByText(label)).toBeInTheDocument();
    });
  });
});

describe('Needs attention', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }).setSystemTime(new Date('2026-12-28T10:00:00+05:00')));
  afterEach(() => void vi.useRealTimers());

  it('lists a date that passed with no outcome first, and never says all clear', () => {
    render(<AttentionCard cases={[kase('r', undefined, { status: 'reserved' }), kase('late', '2026-12-20T09:00:00+05:00')]} />);
    expect(screen.queryByText('All clear')).toBeNull();
    const rows = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(rows).toEqual(['Case lateThe date 20 Dec 2026 has passed with no outcome recorded', 'Case rJudgment reserved — watch for the announcement']);
  });
  it('lists a reserved case whose date has passed once', () => {
    render(<AttentionCard cases={[kase('r', '2026-12-20T09:00:00+05:00', { status: 'reserved' })]} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });
  it('says to check a date that cannot be read', () => {
    render(<AttentionCard cases={[kase('bad', '2026-02-31')]} />);
    expect(screen.getByRole('listitem')).toHaveTextContent('Case badCheck the date');
  });
  it('is all clear when every case has a coming date', () => {
    render(<AttentionCard cases={[kase('ok', '2026-12-29T09:00:00+05:00')]} />);
    expect(screen.getByText('All clear')).toBeInTheDocument();
  });
});

describe('Fees', () => {
  it('the ring does not say all is collected while one case still owes', () => {
    vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
    // Rs 150,000 came in on a case agreed at 50,000; nothing on the other one, agreed at 100,000.
    render(<FeesCard agreed={150000} received={150000} outstanding={100000} rows={[]} />);
    expect(screen.getByRole('img')).toHaveAccessibleName('33% collected');
    vi.unstubAllGlobals();
  });
});
