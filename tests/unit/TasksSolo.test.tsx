import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSamplePractice } from '../fixtures/samplePractice';

const plan = { current: 'solo' as 'solo' | 'chamber' };
vi.mock('next/navigation', () => ({ usePathname: () => '/app/tasks/', useRouter: () => ({ replace: () => {}, push: () => {} }) }));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: plan.current, cloud: false, member: { id: 'm1', name: 'Adv. Test', role: 'senior' } }),
}));

import { TasksView } from '../../src/app/app/tasks/TasksView';

import { getDb, updateDb } from '../../src/lib/store';

beforeEach(() => loadSamplePractice());
afterEach(() => vi.useRealTimers());

const TITLE = 'Prepare written arguments';
const task = () => getDb().tasks.find((t) => t.title === TITLE);
/** A task brought from the device before sign-up ('me'), or held by someone who has left. */
const orphan = () => updateDb((db) => void (db.tasks.find((t) => t.title === TITLE)!.assigneeId = 'me'));

describe('Tasks', () => {
  it('a solo advocate sees tasks by due date, with no By person, Mine only or Assign to', async () => {
    plan.current = 'solo';
    render(<TasksView />);
    expect(await screen.findByText('Next 7 days')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /By person/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Mine only/ })).toBeNull();
  });
  it('a chamber can group by person', async () => {
    plan.current = 'chamber';
    render(<TasksView />);
    expect(await screen.findByRole('tab', { name: /By person/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Mine only/ })).toBeInTheDocument();
  });

  it('asks before deleting, naming the task', async () => {
    plan.current = 'chamber';
    render(<TasksView />);
    fireEvent.click(await screen.findByRole('button', { name: `Delete task: ${TITLE}` }));
    const ask = screen.getByRole('alertdialog', { name: 'Delete this task?' });
    expect(ask).toHaveTextContent(TITLE);
    expect(task()).toBeDefined();
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));
    expect(task()).toBeUndefined();
    expect(await screen.findByRole('status')).toHaveTextContent('Task deleted');
  });

  it('tells two cases with the same title apart in both case lists', async () => {
    plan.current = 'chamber';
    updateDb((db) => {
      const [a, b] = db.cases;
      Object.assign(a, { title: 'Khan v. State', caseNo: 'Crl. A. 1/2026' });
      Object.assign(b, { title: 'Khan v. State', caseNo: '', fileNo: '', courtId: 'lhc' });
    });
    render(<TasksView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add task' }));
    const both = (list: HTMLElement) => within(list).getAllByRole('option', { name: /^Khan v\. State/ }).map((o) => o.textContent);
    expect(both(screen.getByLabelText('Case (optional)'))).toEqual(['Khan v. State (Crl. A. 1/2026)', 'Khan v. State (LHC)']);
    fireEvent.click(screen.getByRole('button', { name: `Edit task: ${TITLE}` }));
    expect(both(within(screen.getByRole('dialog')).getByLabelText('Case (optional)'))).toEqual(['Khan v. State (Crl. A. 1/2026)', 'Khan v. State (LHC)']);
  });

  it('gives edit, delete and the tick box a finger-sized target', async () => {
    plan.current = 'chamber';
    render(<TasksView />);
    for (const el of [await screen.findByRole('button', { name: `Edit task: ${TITLE}` }), screen.getByRole('button', { name: `Delete task: ${TITLE}` }), screen.getByRole('checkbox', { name: `Complete: ${TITLE}` })])
      expect(el).toHaveClass('h-11', 'w-11');
  });

  it('shows a task nobody in the chamber holds under Not assigned, and it can be edited', async () => {
    plan.current = 'chamber';
    orphan();
    render(<TasksView />);
    const col = (await screen.findByRole('heading', { name: 'Not assigned' })).closest('section')!;
    expect(within(col).getByText(TITLE)).toBeInTheDocument();
    fireEvent.click(within(col).getByRole('button', { name: `Edit task: ${TITLE}` }));
    const form = screen.getByRole('dialog');
    expect(within(form).getByLabelText('Assign to')).toHaveDisplayValue('Not assigned');
    fireEvent.change(within(form).getByLabelText('Due'), { target: { value: '2027-02-01' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save changes' }));
    expect(task()).toMatchObject({ due: '2027-02-01', assigneeId: 'me' });
    fireEvent.click(await within(col).findByRole('button', { name: `Edit task: ${TITLE}` }));
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'm2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(task()?.assigneeId).toBe('m2');
  });

  it('a solo advocate can edit a task brought from the device; it becomes theirs', async () => {
    plan.current = 'solo';
    orphan();
    render(<TasksView />);
    fireEvent.click(await screen.findByRole('button', { name: `Edit task: ${TITLE}` }));
    fireEvent.change(screen.getByLabelText('Due'), { target: { value: '2027-02-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(task()).toMatchObject({ due: '2027-02-01', assigneeId: 'm1' });
  });

  it('marks a task overdue the morning after, on a page left open overnight', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-25T20:00:00+05:00'));
    loadSamplePractice();
    updateDb((db) => void (db.tasks = [{ ...db.tasks[0], title: 'File reply', done: false, due: '2026-12-25' }]));
    plan.current = 'solo';
    render(<TasksView />);
    expect(await screen.findByText('Due today')).toBeInTheDocument();
    vi.setSystemTime(new Date('2026-12-26T08:30:00+05:00'));
    await waitFor(() => {
      window.dispatchEvent(new Event('focus'));
      expect(screen.getByText('Overdue · 25 Dec 2026')).toBeInTheDocument();
    });
  });
});
