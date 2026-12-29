import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const params = new URLSearchParams();
const router = { replace: () => {}, push: () => {} };
vi.mock('next/navigation', () => ({ usePathname: () => '/app/today/', useRouter: () => router, useSearchParams: () => params }));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: false, ready: true, chamberName: 'Test', member: { id: 'm1', name: 'Ayesha Khan', role: 'senior' } }),
}));

import { CaseDetail } from '../../src/app/app/case/CaseDetail';
import CasesPage from '../../src/app/app/cases/page';
import DiaryPage from '../../src/app/app/diary/page';
import InsightsPage from '../../src/app/app/insights/page';
import MunshiPage from '../../src/app/app/munshi/page';
import DashboardPage from '../../src/app/app/page';
import TodayPage from '../../src/app/app/today/page';
import { setScreenDateLang } from '../../src/lib/dates';
import { LanguageProvider } from '../../src/lib/i18n';
import { updateDb } from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} });
  loadSamplePractice();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setScreenDateLang('en');
});

/** Put one unreadable date in every place where the case k1 keeps one, as older versions allowed. */
function spoil(bad: string) {
  updateDb((db) => {
    const c = db.cases.find((x) => x.id === 'k1')!;
    Object.assign(c, { nextHearing: bad, filedOn: bad });
    c.hearings[0].date = bad;
    c.hearings[1].nextDate = bad;
    c.work![0].date = bad;
    Object.assign(db.diary[0], { date: bad, caseId: 'k1' });
    Object.assign(db.docs[0], { uploadedOn: bad, caseId: 'k1' });
    Object.assign(db.tasks[0], { due: bad, caseId: 'k1' });
    db.fees.find((f) => f.caseId === 'k1')!.payments.push({ date: bad, amount: 100, mode: 'Cash' });
    db.expenses.push({ id: 'e1', caseId: 'k1', date: bad, amount: 100, kind: 'Travel', reimbursed: false });
  });
}
const BROKEN = /Invalid Date|NaN|undefined/;

describe.each(['en', 'ur'] as const)('dates saved wrongly by an older version (%s)', (lang) => {
  it.each(['20277-01-05T09:00:00+05:00', '0026-12-30T09:00:00+05:00', ''])('stop no page: "%s"', async (bad) => {
    spoil(bad);
    const show = (el: React.ReactElement) => render(<LanguageProvider initialLang={lang}>{el}</LanguageProvider>).container;
    // Loaded, not left on "Loading": the first three are the pages a payment or a hearing without a date used to stop.
    for (const [name, el] of Object.entries({ dashboard: <DashboardPage />, today: <TodayPage />, diary: <DiaryPage />, insights: <InsightsPage /> })) {
      const page = show(el);
      await waitFor(() => expect(page.textContent!.length, name).toBeGreaterThan(200));
      cleanup();
    }
    for (const [name, el] of Object.entries({ cases: <CasesPage />, munshi: <MunshiPage /> })) {
      const page = show(el);
      await waitFor(() => expect(page.textContent!.length, name).toBeGreaterThan(200));
      expect(page.textContent, name).not.toMatch(BROKEN);
      cleanup();
    }
    const page = show(<CaseDetail id="k1" />);
    const tabs = (await screen.findAllByRole('tab')).length;
    expect(tabs).toBe(6);
    for (let i = 0; i < tabs; i++) {
      fireEvent.click(screen.getAllByRole('tab')[i]);
      await act(async () => {});
      expect(page.textContent, `case tab ${i}`).not.toMatch(BROKEN);
    }
  });
});
