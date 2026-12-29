/** The frame around every page of the app: who may open what, the tab's name, the skip link, notices and search. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({ view: 'on', cloud: true, path: '/app/', undone: [] as string[], went: [] as string[], db: null as unknown }));
vi.mock('next/navigation', () => ({ usePathname: () => world.path, useRouter: () => ({ push: (h: string) => world.went.push(h) }) }));
const Pass = vi.hoisted(() => ({ children }: { children?: React.ReactNode }) => children ?? null);
vi.mock('../../src/components/shell/CloudProvider', () => ({ CloudProvider: Pass, useCloud: () => ({ view: world.view, enabled: true, sync: { undone: world.undone, cases: [] } }) }));
vi.mock('../../src/components/shell/RoleProvider', () => ({ RoleProvider: Pass, useRole: () => ({ role: 'senior', setRole() {}, plan: 'chamber', cloud: world.cloud, ready: true, member: { id: 'm', name: 'A', role: 'senior' } }) }));
vi.mock('../../src/components/shell/ThemeProvider', () => ({ ThemeProvider: Pass, useTheme: () => ({ resolved: 'light', toggle() {} }) }));
vi.mock('../../src/components/shell/MfaChallenge', () => ({ MfaGate: Pass }));
vi.mock('../../src/components/shell/CloudGate', () => ({ ChamberSetup: () => 'Set up your chamber', Unreachable: () => 'Unreachable' }));
vi.mock('../../src/components/shell/Topbar', () => ({ Topbar: () => null }));
vi.mock('../../src/components/shell/DeviceBanner', () => ({ DeviceBanner: () => null }));
vi.mock('../../src/lib/useData', () => ({ useData: () => world.db, useLoadFailed: () => false }));

import { AppShell } from '../../src/components/shell/AppShell';
import { CommandPalette } from '../../src/components/shell/CommandPalette';
import { usePageTitle } from '../../src/components/shell/PageTitle';

const shell = (page: React.ReactNode = 'PAGE CONTENT') => <AppShell>{page}</AppShell>;
beforeEach(() => {
  window.localStorage.clear();
  Object.assign(world, { view: 'on', cloud: true, path: '/app/', undone: [], went: [], db: null });
  document.title = 'Wakeel Pro — Practice dashboard for Pakistani lawyers';
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => vi.unstubAllGlobals());

describe('someone signed in without a chamber', () => {
  it('sees the chamber setup with a way to their account, and can open the account page', () => {
    world.view = 'choose';
    const r = render(shell());
    expect(document.body.textContent).toContain('Set up your chamber');
    expect(document.body.textContent).not.toContain('PAGE CONTENT');
    expect(screen.getByRole('link', { name: 'Your account' }).getAttribute('href')).toMatch(/^\/app\/account\/?$/);
    world.path = '/app/account/';
    r.rerender(shell());
    expect(document.body.textContent).toContain('PAGE CONTENT');
    expect(document.body.textContent).not.toContain('Set up your chamber');
  });
});

describe('finding one’s way', () => {
  function CasePage({ title }: { title?: string }) {
    usePageTitle(title);
    return <p>case</p>;
  }

  it('the tab is named after the page at once, and a case can name itself', async () => {
    world.path = '/app/diary/';
    const r = render(shell());
    expect(document.title).toBe('Digital Diary · Wakeel Pro');
    // Next.js puts its own title back with the new page
    await act(async () => void (document.title = 'Wakeel Pro — Practice dashboard for Pakistani lawyers'));
    expect(document.title).toBe('Digital Diary · Wakeel Pro');
    world.path = '/app/case/';
    r.rerender(shell(<CasePage />));
    expect(document.title).toBe('Case · Wakeel Pro');
    r.rerender(shell(<CasePage title="Ali v. State" />));
    expect(document.title).toBe('Ali v. State · Wakeel Pro');
    world.path = '/app/account/';
    r.rerender(shell());
    expect(document.title).toBe('Your account · Wakeel Pro');
    r.unmount();
    expect(document.title).toContain('Practice dashboard');
  });

  it('a title with extra spaces in it is set once: the browser squeezes them, and setting it for ever would freeze the page', async () => {
    const real = Object.getOwnPropertyDescriptor(Document.prototype, 'title')!;
    let named = 0;
    const spy = vi.spyOn(document, 'title', 'set').mockImplementation((v) => {
      if (++named <= 20) real.set!.call(document, v); // stops there instead of hanging the test
    });
    world.path = '/app/case/';
    render(shell(<CasePage title={'Ali  v.\nThe   State'} />));
    await act(async () => {});
    expect(document.title).toBe('Ali v. The State · Wakeel Pro');
    expect(named).toBeLessThan(6);
    spy.mockRestore();
  });

  it('the first Tab stop goes straight to the page', () => {
    render(shell());
    const skip = screen.getByRole('link', { name: 'Skip to the page' });
    expect(document.querySelector('a, button')).toBe(skip);
    fireEvent.click(skip);
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });
});

describe('the notice that changes were undone', () => {
  it('says it in English and in Urdu, naming every part', () => {
    world.undone = ['causeList', 'fees', 'userTemplates'];
    render(shell());
    const text = screen.getByRole('alert').textContent!;
    expect(text).toContain('Some changes to cause list entries, fee records, templates were not saved');
    expect(text).toContain('کاز لسٹ کے اندراج، فیس کے اندراجات، نمونے میں کچھ تبدیلیاں محفوظ نہیں ہوئیں');
  });
});

describe('Ctrl+K search', () => {
  const many = (n: number) => ({
    cases: Array.from({ length: n }, (_, i) => ({ id: `k${i}`, caseNo: `W.P. ${i}/2026`, title: `Party ${i} v. The State`, category: 'civil' })),
    clients: [{ id: 'c7', name: 'Zahid Khan', city: 'Lahore' }],
    statutes: [],
    templates: [],
  });
  const type = (q: string) => fireEvent.change(screen.getByRole('combobox'), { target: { value: q } });

  it('draws a limited number of cases and finds the rest by typing', () => {
    world.db = many(3000);
    render(<CommandPalette open setOpen={() => {}} />);
    expect(screen.getAllByText(/^Party/)).toHaveLength(50);
    expect(screen.getByText(/and 2950 more/)).toBeInTheDocument();
    type('2999/2026');
    expect(screen.getAllByText(/^Party/)).toHaveLength(1);
    type('nothing like this');
    expect(screen.getByText(/Nothing matches that/)).toBeInTheDocument();
  });

  it('opens the client that was picked, by number and not by name', () => {
    world.db = many(1);
    render(<CommandPalette open setOpen={() => {}} />);
    type('zahid');
    fireEvent.click(screen.getByText('Zahid Khan'));
    expect(world.went).toEqual(['/app/clients/?id=c7']);
  });

  it('Enter opens the first thing found', () => {
    world.db = many(3000);
    render(<CommandPalette open setOpen={() => {}} />);
    type('2999/2026');
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });
    expect(world.went).toEqual(['/app/case/?id=k2999']);
  });

  it('offers another role only where that works: a practice kept on this device', () => {
    const r = render(<CommandPalette open setOpen={() => {}} />);
    expect(screen.queryByText(/Preview as/)).toBeNull();
    expect(screen.getByText('Switch to dark mode')).toBeInTheDocument();
    r.unmount();
    world.cloud = false;
    render(<CommandPalette open setOpen={() => {}} />);
    expect(screen.getAllByText(/Preview as/)).toHaveLength(2);
  });
});
