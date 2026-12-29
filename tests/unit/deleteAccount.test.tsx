/** Deleting an account: the person's private files go from the server too, and this device's own practice only if they say so. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const srv = vi.hoisted(() => ({
  files: {} as Record<string, string[]>,
  /** Approved library uploads: the server keeps these whatever the uploader asks. */
  approved: [] as string[],
  plan: [] as { chamber_id: string; chamber_name: string; action: string; others: number }[],
  calls: [] as string[],
  failList: '',
  view: 'on',
}));
vi.mock('../../src/lib/cloud/client', async (original) => ({
  ...(await original<object>()),
  cloudEnabled: true,
  liveUserId: async () => 'me-1',
  storedLogin: () => ({ id: 'me-1', email: 'me@example.com', name: 'Me', expired: false, needsCode: false }),
  supabase: () => ({
    rpc: async (name: string) => {
      srv.calls.push(name);
      return { data: name === 'account_deletion_plan' ? srv.plan : null, error: null };
    },
    storage: {
      from: (bucket: string) => ({
        list: async (prefix: string) => {
          srv.calls.push(`list ${bucket}/${prefix}`);
          if (srv.failList === bucket) return { data: null, error: { message: 'Bucket not found' } };
          const names = new Map<string, boolean>();
          for (const p of srv.files[bucket] ?? []) if (p.startsWith(`${prefix}/`)) names.set(p.slice(prefix.length + 1).split('/')[0], p.slice(prefix.length + 1).includes('/'));
          return { data: [...names].map(([name, folder]) => ({ name, id: folder ? null : name })), error: null };
        },
        remove: async (paths: string[]) => {
          srv.files[bucket] = srv.files[bucket].filter((p) => !paths.includes(p) || srv.approved.includes(p));
          return { data: [], error: null };
        },
      }),
    },
  }),
}));
const signOut = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../../src/components/shell/CloudProvider', () => ({ useCloud: () => ({ view: srv.view, email: 'me@example.com', signOut }), useSignOut: () => async () => {} }));
vi.mock('../../src/components/shell/RoleProvider', () => ({ useRole: () => ({ role: 'senior', member: { id: 'me-1', name: 'Me' }, plan: 'chamber' }) }));
vi.mock('../../src/components/reminders/PhoneReminders', () => ({ PhoneReminders: () => 'phone reminders card' }));

import AccountPage from '../../src/app/app/account/page';
import { deleteMyAccount } from '../../src/lib/cloud/account';
import { getDb, getMode } from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

beforeEach(() => {
  window.localStorage.clear();
  srv.calls = [];
  srv.failList = '';
  srv.view = 'on';
  srv.approved = ['me-1/ok.pdf'];
  srv.plan = [{ chamber_id: 'c1', chamber_name: 'Mine', action: 'delete', others: 0 }];
  srv.files = {
    'chamber-files': ['c1/d1-a.pdf', 'c1/billing/r.pdf', 'c2/d9-theirs.pdf', 'users/me-1/d2-private.pdf', 'users/me-10/d3-other.pdf'],
    'library-uploads': ['me-1/waiting.pdf', 'me-1/ok.pdf', 'other/x.pdf'],
  };
});

describe('deleteMyAccount', () => {
  it('removes the private files and unapproved library uploads, just before the account goes', async () => {
    await deleteMyAccount();
    expect(srv.files['chamber-files']).toEqual(['c2/d9-theirs.pdf', 'users/me-10/d3-other.pdf']);
    expect(srv.files['library-uploads']).toEqual(['me-1/ok.pdf', 'other/x.pdf']);
    expect(srv.calls.at(-1)).toBe('delete_my_account');
    expect(srv.calls.at(-2)).toBe('list chamber-files/users/me-1');
  });

  it('does so for someone whose chamber stays, and without a library bucket', async () => {
    srv.plan = [{ chamber_id: 'c2', chamber_name: 'Theirs', action: 'leave', others: 2 }];
    srv.failList = 'library-uploads';
    await deleteMyAccount();
    expect(srv.files['chamber-files']).toEqual(['c1/d1-a.pdf', 'c1/billing/r.pdf', 'c2/d9-theirs.pdf', 'users/me-10/d3-other.pdf']);
    expect(srv.calls.at(-1)).toBe('delete_my_account');
  });
});

describe('the practice saved only on this device', () => {
  const go = async (tick: boolean) => {
    render(<AccountPage />);
    await screen.findByText(/will be deleted/, { selector: 'span:not([class])' }).catch(() => screen.findAllByText(/will be deleted/));
    const box = screen.queryByRole('checkbox', { name: 'Delete it from this device too' });
    if (tick) fireEvent.click(box!);
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    await waitFor(() => expect(srv.calls.at(-1)).toBe('delete_my_account'));
    await waitFor(() => expect(signOut).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 50));
    return box;
  };
  beforeEach(() => void signOut.mockClear());

  it('is named with its cases, and stays unless the person ticks the box', async () => {
    loadSamplePractice();
    const cases = getDb().cases.length;
    await go(false);
    expect(screen.getByText(new RegExp(`not part of your account \\(${cases} case`))).toBeInTheDocument();
    expect(getMode()).toBe('mine');
    expect(getDb().cases).toHaveLength(cases);
  });

  it('goes when they tick it', async () => {
    loadSamplePractice();
    await go(true);
    expect(getMode()).toBe('new');
  });

  it('is not mentioned when there is none', async () => {
    window.localStorage.setItem('lb.lang', 'en');
    expect(await go(false)).toBeNull();
    expect(window.localStorage.getItem('lb.lang')).toBeNull(); // the device is cleared, as before
  });
});

describe('signed in with no chamber open', () => {
  it('can delete the account, and is not offered a download that would hold nothing', async () => {
    srv.view = 'choose';
    srv.plan = [];
    render(<AccountPage />);
    expect(await screen.findByRole('button', { name: 'Delete my account' })).toBeInTheDocument();
    expect(screen.getByText('me@example.com')).toBeInTheDocument();
    expect(screen.queryByText(/You are not signed in/)).toBeNull();
    expect(screen.queryByText(/Role:/)).toBeNull();
    expect(screen.queryByText(/phone reminders card/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Download \(.json\)/ })).toBeNull();
    expect(screen.getByText(/Open a chamber first/)).toBeInTheDocument();
  });

  it('nothing changes for someone who is not signed in', () => {
    srv.view = 'off';
    render(<AccountPage />);
    expect(screen.getByText(/You are not signed in/)).toBeInTheDocument();
    expect(screen.getByText(/phone reminders card/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete my account' })).toBeNull();
  });
});
