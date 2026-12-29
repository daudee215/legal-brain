/** The Chamber page of a signed-in chamber: what leaving, removing and changing a role really do. */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Chamber from '../../src/lib/cloud/chamber';
import type * as Sync from '../../src/lib/cloud/sync';
import type * as StatusLinks from '../../src/lib/cloud/statusLinks';
import type { Role } from '../../src/types';

const m = vi.hoisted(() => ({ role: 'senior' as string, calls: [] as string[], unsent: false, links: 0, restart: vi.fn() }));
vi.mock('../../src/components/shell/RoleProvider', () => ({ useRole: () => ({ role: m.role, plan: 'chamber', cloud: true, member: { id: 'me', name: 'Sana', role: m.role } }) }));
vi.mock('../../src/components/shell/CloudProvider', () => ({ useCloud: () => ({ view: 'on', restart: m.restart }) }));
vi.mock('../../src/lib/cloud/payments', () => ({ billingInfo: async () => null, myPayments: async () => ({ paidUntil: null, payments: [] }) }));
vi.mock('../../src/lib/cloud/referrals', () => ({ myReferrals: async () => null }));
vi.mock('../../src/lib/cloud/chamber', async (orig) => ({
  ...(await orig<typeof Chamber>()),
  listInvites: async () => [],
  leaveChamber: async () => void m.calls.push('leave'),
  removeMember: async (_c: string, id: string) => void m.calls.push(`remove ${id}`),
  setMemberRole: async (_c: string, id: string, role: Role) => void m.calls.push(`role ${id} ${role}`),
}));
vi.mock('../../src/lib/cloud/statusLinks', async (orig) => ({
  ...(await orig<typeof StatusLinks>()),
  memberStatusLinks: async (_c: string, id: string, end = false) => {
    if (end) m.calls.push(`end links ${id}`);
    return m.links;
  },
}));
vi.mock('../../src/lib/cloud/sync', async (orig) => ({
  ...(await orig<typeof Sync>()),
  refreshSync: async () => {},
  flushSync: async () => void m.calls.push('flush'),
  hasUnsyncedChanges: () => m.unsent,
}));

import ChamberPage from '../../src/app/app/chamber/page';
import { setMemberAccess, settingsOf } from '../../src/lib/chamberSettings';
import { emptyPrivate, type PrivatePart } from '../../src/lib/privateSplit';
import { enterCloud, getDb, leaveCloud, newPractice, setPrivateLayer } from '../../src/lib/store';
import { samplePractice as seed } from '../fixtures/samplePractice';

const member = (id: string, name: string, role: Role) => ({ id, name, email: `${id}@example.com`, role });
const open = async (role: Role, priv: Partial<PrivatePart> = {}, others = [member('jun', 'Bilal', 'junior'), member('sen', 'Omar', 'senior')]) => {
  m.role = role;
  const me = member('me', 'Sana', role);
  enterCloud({ ...newPractice(), chamber: { id: 'c1', name: 'Test Chamber', plan: 'chamber', members: [me, ...others] }, me }, () => {});
  const part = { ...emptyPrivate(), ...priv };
  setPrivateLayer({ meId: 'me', get: () => part, set: () => {}, base: () => null, ready: () => true });
  render(<ChamberPage />);
};
const own = (id: string) => settingsOf(getDb())?.memberAccess?.[id];

beforeEach(() => {
  leaveCloud();
  setPrivateLayer(null);
  m.calls = [];
  m.unsent = false;
  m.links = 0;
  m.restart.mockClear();
});

describe('leaving a chamber', () => {
  it('says what happens to the private items this person keeps in it', async () => {
    await open('junior', { cases: [{ ...structuredClone(seed.cases[0]), id: 'p1', private: true }], books: [{ id: 'b1' } as never] });
    fireEvent.click(await screen.findByRole('button', { name: 'Leave chamber' }));
    expect(await screen.findByRole('alertdialog')).toHaveTextContent(/You have 2 private item\(s\) here.*not deleted.*download them.*bring them into your next chamber/);
  });

  it('says nothing about private items when there are none', async () => {
    await open('junior');
    fireEvent.click(await screen.findByRole('button', { name: 'Leave chamber' }));
    expect(await screen.findByRole('alertdialog')).not.toHaveTextContent(/private/);
  });

  it('is open to a clerk, who may not see the team', async () => {
    await open('clerk');
    expect(await screen.findByRole('button', { name: 'Leave chamber' })).toBeInTheDocument();
    expect(screen.queryByText('Bilal')).toBeNull();
    expect(screen.queryByText('What each role can do')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Leave chamber' }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Leave chamber' }));
    await waitFor(() => expect(m.restart).toHaveBeenCalled());
    expect(m.calls).toEqual(['leave']);
  });

  it('still stops the only senior while others remain', async () => {
    await open('senior', {}, [member('jun', 'Bilal', 'junior')]);
    fireEvent.click(await screen.findByRole('button', { name: 'Leave chamber' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/only senior/);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('a member with rights of their own', () => {
  const pick = async (role: Role) => fireEvent.change((await screen.findAllByLabelText('Role of Bilal'))[0], { target: { value: role } });

  it('shows it beside the role', async () => {
    await open('senior');
    await screen.findAllByLabelText('Role of Bilal');
    expect(screen.queryByText('Own rights')).toBeNull();
    act(() => setMemberAccess('jun', ['cases.edit']));
    expect((await screen.findAllByText('Own rights')).length).toBeGreaterThan(0);
  });

  it('loses them when the role changes, and the change is reported only once that is saved', async () => {
    await open('senior');
    act(() => setMemberAccess('jun', ['cases.edit']));
    await pick('clerk');
    expect(await screen.findByText(/Bilal is now Clerk.*own rights.*removed/i)).toBeInTheDocument();
    expect(own('jun')).toBeUndefined();
    expect(m.calls).toEqual(['role jun clerk', 'flush']);
  });

  it('is not reported as done when the server did not get it', async () => {
    await open('senior');
    act(() => setMemberAccess('jun', ['cases.edit']));
    m.unsent = true;
    await pick('clerk');
    expect(await screen.findByRole('alert')).toHaveTextContent(/still has the rights you gave them personally/);
    expect(screen.queryByText(/is now Clerk/)).toBeNull();
  });

  it('does not get them back when removed and invited again', async () => {
    await open('senior');
    act(() => setMemberAccess('jun', ['cases.edit']));
    fireEvent.click((await screen.findAllByRole('button', { name: 'Remove Bilal' }))[0]);
    const box = await screen.findByRole('alertdialog');
    expect(box).toHaveTextContent(/Anything Bilal kept private stays theirs/);
    fireEvent.click(within(box).getByRole('button', { name: 'Remove member' }));
    await screen.findByText('Bilal removed');
    expect(own('jun')).toBeUndefined();
    expect(m.calls).toEqual(['remove jun', 'flush']);
  });

  it('a plain role change says only that', async () => {
    await open('senior');
    await pick('clerk');
    expect(await screen.findByText('Bilal is now Clerk')).toBeInTheDocument();
    expect(m.calls).toEqual(['role jun clerk']);
  });
});

describe('client links made by someone who loses the right to make them', () => {
  const links = async () => within(await screen.findByRole('alertdialog', { name: 'End their client links too?' }));

  it('are counted after they are removed, and end only when the senior says so', async () => {
    m.links = 3;
    await open('senior');
    fireEvent.click((await screen.findAllByRole('button', { name: 'Remove Bilal' }))[0]);
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove member' }));
    const box = await links();
    expect(box.getByText('Client links made by Bilal that still work: 3')).toBeInTheDocument();
    expect(m.calls).toEqual(['remove jun']);
    fireEvent.click(box.getByRole('button', { name: 'End these links' }));
    expect(await screen.findByText('Client links ended')).toBeInTheDocument();
    expect(m.calls).toEqual(['remove jun', 'end links jun']);
  });

  it('are offered when a new role may no longer edit cases, and not when it still may', async () => {
    m.links = 1;
    await open('senior');
    const pick = async (role: Role) => fireEvent.change((await screen.findAllByLabelText('Role of Bilal'))[0], { target: { value: role } });
    await pick('senior');
    await screen.findByText('Bilal is now Senior');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await pick('clerk');
    fireEvent.click((await links()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(m.calls).toEqual(['role jun senior', 'role jun clerk']);
  });
});
