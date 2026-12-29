/** Shared parts of every screen: forms, messages, tables, buttons, the notifications bell. */
import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({ role: 'clerk', items: [] as unknown[] }));
vi.mock('../../src/components/shell/RoleProvider', () => ({ useRole: () => ({ role: world.role, plan: 'chamber', cloud: true }) }));
vi.mock('../../src/components/shell/CloudProvider', () => ({ useCloud: () => ({ view: 'on', sync: { chamberId: 'c1' } }) }));
vi.mock('../../src/lib/cloud/feedback', async (original) => ({ ...(await original<object>()), myFeedback: async () => [] }));
vi.mock('../../src/lib/useData', () => ({ useData: () => world.items, useLoadFailed: () => false }));

import { FeedbackDialog } from '../../src/components/shell/FeedbackDialog';
import { NotificationsMenu } from '../../src/components/shell/Notifications';
import { RoleGate } from '../../src/components/shell/RoleGate';
import { btn, DataTable } from '../../src/components/ui';
import { ConfirmDialog } from '../../src/components/ui/ConfirmDialog';
import { errorText } from '../../src/components/ui/errorText';
import { attempt, FormModal } from '../../src/components/ui/Modal';
import { useToast } from '../../src/components/ui/Toast';
import { friendlyError } from '../../src/lib/cloud/client';
import { LanguageProvider } from '../../src/lib/i18n';
import { DICT } from '../../src/lib/i18n-dict';

const urdu = (ui: React.ReactNode) => {
  window.localStorage.setItem('lb.lang', 'ur');
  return render(<LanguageProvider>{ui}</LanguageProvider>);
};
beforeEach(() => {
  window.localStorage.clear();
  world.items = [];
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(window, 'matchMedia');
});

describe('a form in a window', () => {
  const open = () => {
    const onClose = vi.fn();
    render(
      <FormModal title="Add a case" onClose={onClose} onSubmit={() => {}}>
        <input aria-label="Title" defaultValue="" />
      </FormModal>,
    );
    return { onClose, window: screen.getByRole('dialog'), field: screen.getByLabelText('Title') };
  };

  it('closes by a press outside or Escape while nothing was typed', () => {
    const f = open();
    fireEvent.mouseDown(f.window);
    fireEvent.keyDown(f.field, { key: 'Escape' });
    expect(f.onClose).toHaveBeenCalledTimes(2);
  });

  it('once something was typed, a press outside does nothing and Escape asks first', () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const f = open();
    fireEvent.change(f.field, { target: { value: 'Ali v. State' } });
    fireEvent.mouseDown(f.window);
    expect(ask).not.toHaveBeenCalled();
    fireEvent.keyDown(f.field, { key: 'Escape' });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(f.onClose).not.toHaveBeenCalled();
    ask.mockReturnValue(true);
    fireEvent.keyDown(f.field, { key: 'Escape' });
    expect(f.onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(f.onClose).toHaveBeenCalledTimes(2);
  });
});

describe('the keyboard in a window', () => {
  /** Tab and Shift+Tab go round inside, Escape still works after that, and the focus goes back where it was. */
  const goesRound = (ui: (onClose: () => void) => React.ReactNode, role: string, first: string) => {
    const before = document.body.appendChild(document.createElement('button'));
    before.focus();
    const onClose = vi.fn();
    const { unmount } = render(<>{ui(onClose)}</>);
    const box = screen.getByRole(role);
    expect(document.activeElement).toBe(within(box).queryByLabelText(first) ?? within(box).getByRole('button', { name: first }));
    const all = [...box.querySelectorAll<HTMLElement>('button, input')];
    all.at(-1)!.focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(all[0]);
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(all.at(-1));
    act(() => (document.activeElement as HTMLElement).blur()); // as a tap on plain text does
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    expect(document.activeElement).toBe(before);
    before.remove();
  };

  it('stays in a form, starting at its first field', () => {
    goesRound((onClose) => <FormModal title="Edit" onClose={onClose} onSubmit={() => {}}><input aria-label="Title" /></FormModal>, 'dialog', 'Title');
  });
  it('is left to the search when that is open over a form', () => {
    const onClose = vi.fn();
    render(
      <>
        <FormModal title="Edit" onClose={onClose} onSubmit={() => {}}><input aria-label="Title" /></FormModal>
        <div role="dialog" aria-label="Search"><input aria-label="Find" /></div>
      </>,
    );
    screen.getByLabelText('Find').focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByLabelText('Find'));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    screen.getByLabelText('Title').focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('stays in a question, starting at Cancel', () => {
    goesRound((onClose) => <ConfirmDialog c={{ title: 'Restore?', body: 'All of it', confirm: 'Restore', run: () => {} }} onClose={onClose} />, 'alertdialog', 'Cancel');
  });
});

it('a quick double tap on the confirm button does the thing once', () => {
  const run = vi.fn();
  render(<ConfirmDialog c={{ title: 'Delete?', body: 'This case', confirm: 'Delete', run }} onClose={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  expect(run).toHaveBeenCalledTimes(1);
});

describe('messages in Urdu', () => {
  it('a form error thrown in English is shown in Urdu', () => {
    let shown = '';
    attempt(() => { throw new Error('Client name is required'); }, (m) => (shown = m), () => {});
    urdu(<FormModal title="x" error={shown} onClose={() => {}} onSubmit={() => {}}>{null}</FormModal>);
    expect(screen.getByRole('alert')).toHaveTextContent('موکل کا نام لکھیں۔');
  });

  it('keeps the case title in the file number message, the key of an error that has one, and unknown errors as they are', () => {
    const t = (k: string, v?: Record<string, string | number>, fallback?: string) =>
      Object.entries(v ?? {}).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), (DICT as Record<string, { ur: string }>)[k]?.ur ?? fallback ?? k);
    expect(errorText(new Error('That file number is already used by Ali v. State'), t)).toBe('یہ فائل نمبر پہلے سے Ali v. State کا ہے۔');
    expect(errorText(Object.assign(new Error('x'), { key: 'edit.cancel' }), t)).toBe(DICT['edit.cancel'].ur);
    expect(errorText(new Error('disk on fire'), t)).toBe('disk on fire');
    expect(errorText('پہلے سے اردو', t)).toBe('پہلے سے اردو');
  });

  it('there is Urdu for every message the saving code and the server give', () => {
    const saving = ['mutations.ts', 'store.ts', 'cloud/sync.ts'].map((f) => readFileSync(`src/lib/${f}`, 'utf8')).join('\n');
    const thrown = [...saving.matchAll(/(?:new Error|expected)\('([^']+)'\)/g)].map((m) => m[1]);
    expect(thrown.length).toBeGreaterThan(30);
    const server = ['Invalid login credentials', 'User already registered', 'Password should be at least 6', 'Email not confirmed', 'invite not found', 'invite already used', 'invite expired', 'chamber is full', 'too many members for the plan', 'different from the old', 'rate limit', 'Failed to fetch'].map((m) => friendlyError(new Error(m)));
    expect([...thrown, ...server].filter((m) => !(`err.${m}` in DICT))).toEqual([]);
  });

  it('a closed section and a question say so in Urdu', () => {
    urdu(<RoleGate action="billing">{null}</RoleGate>);
    expect(screen.getByRole('heading')).toHaveTextContent('اس حصے کی اجازت نہیں');
    expect(document.body.textContent).toContain('منشی');
    urdu(<ConfirmDialog c={{ title: 'x', body: 'y', confirm: 'z', run: () => {} }} onClose={() => {}} />);
    expect(screen.getByRole('button', { name: DICT['edit.cancel'].ur })).toBeInTheDocument();
    expect(screen.queryByText('Cancel')).toBeNull();
  });
});

describe('short messages', () => {
  function Both() {
    const toast = useToast();
    return (
      <header data-testid="bar">
        <button onClick={() => toast.show('Saved')}>ok</button>
        <button onClick={() => toast.fail('Could not restore')}>bad</button>
        {toast.node}
      </header>
    );
  }
  it('a failure looks different, stays longer and can be closed; both are outside the bar that made them', () => {
    vi.useFakeTimers();
    render(<Both />);
    fireEvent.click(screen.getByText('ok'));
    expect(screen.getByTestId('bar')).not.toContainElement(screen.getByRole('status'));
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.click(screen.getByText('bad'));
    act(() => vi.advanceTimersByTime(3000));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not restore');
    expect(alert.className).toContain('text-danger');
    fireEvent.click(within(alert).getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('"Report a problem" opens over the whole page, not inside the top bar', async () => {
    render(
      <header data-testid="bar">
        <FeedbackDialog open onClose={() => {}} onSent={() => {}} />
      </header>,
    );
    await act(async () => {});
    expect(screen.getByTestId('bar')).not.toContainElement(screen.getByRole('dialog'));
  });
});

describe('a table of many rows', () => {
  const table = (wide?: boolean) => {
    if (wide !== undefined) Object.assign(window, { matchMedia: () => ({ matches: wide, addEventListener() {}, removeEventListener() {} }) });
    render(<DataTable rows={['a', 'b']} columns={[{ header: 'Name', cell: (r) => <i>{r}</i> }]} rowKey={(r) => r} />);
    return { table: !!document.querySelector('table'), cards: !!document.querySelector('ul'), rows: document.querySelectorAll('i').length };
  };
  it('is drawn once: as a table on a computer', () => expect(table(true)).toEqual({ table: true, cards: false, rows: 2 }));
  it('is drawn once: as cards on a phone', () => expect(table(false)).toEqual({ table: false, cards: true, rows: 2 }));
});

describe('the bronze button', () => {
  const css = readFileSync('src/app/globals.css', 'utf8').replace(/\r\n/g, '\n');
  const tokens = (selector: string) =>
    Object.fromEntries([...(css.split(`\n${selector} {`)[1]?.split('\n}')[0] ?? '').matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const text = (dark: boolean) => btn.bronze.match(dark ? /dark:text-(\S+)/ : /(?:^| )text-(ivory|paper|ink|cream)/)?.[1] ?? 'ivory';

  it.each(['', 'emerald', 'navy', 'burgundy', 'teal'])('can be read in light and dark (scheme "%s")', (scheme) => {
    const day = { ...tokens(':root'), ...(scheme ? tokens(`html[data-accent='${scheme}']`) : {}) };
    const night = { ...day, ...tokens('.dark'), ...(scheme ? tokens(`html.dark[data-accent='${scheme}']`) : {}) };
    expect(contrast(day[text(false)], day.bronze)).toBeGreaterThan(4.5);
    expect(contrast(night[text(true)], night.bronze)).toBeGreaterThan(4.5);
  });
});

describe('the notifications bell', () => {
  it('is not there while there is nothing to show', () => {
    render(<NotificationsMenu />);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('speaks Urdu when the app does', () => {
    world.items = [{ id: 'n1', kind: 'hearing', title: 'پیشی', date: '2026-12-28', read: false }];
    urdu(<NotificationsMenu />);
    const bell = screen.getByRole('button', { name: 'اطلاعات, 1 نہ پڑھی گئیں' });
    fireEvent.click(bell);
    expect(screen.getByRole('region', { name: 'اطلاعات' })).toBeInTheDocument();
    expect(screen.getByText('سب کو پڑھا ہوا کریں')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'تمام اطلاعات دیکھیں' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/[A-Za-z]{4}/);
  });
});
