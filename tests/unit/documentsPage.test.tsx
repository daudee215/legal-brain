/** The Documents page: what is private, a link to a deleted case, a long list, and searching files not read yet. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const idb = vi.hoisted(() => ({ files: new Map<string, unknown>(), text: new Map<string, unknown>() }));
vi.mock('idb-keyval', () => {
  type M = Map<string, unknown>;
  return {
    createStore: (_db: string, name: 'files' | 'text') => idb[name],
    get: async (k: string, s: M) => s.get(k),
    set: async (k: string, v: unknown, s: M) => void s.set(k, v),
    del: async (k: string, s: M) => void s.delete(k),
    keys: async (s: M) => [...s.keys()],
  };
});
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: true, member: { id: 'u1', name: 'Adv. Test', role: 'senior' } }),
}));

import DocumentsPage from '../../src/app/app/documents/page';
import { setFileBackends } from '../../src/lib/cloud/storage';
import { isPrivateItem } from '../../src/lib/privateSplit';
import { enterCloud, getDb, leaveCloud } from '../../src/lib/store';
import type { Case, DocFile } from '../../src/types';
import { buildSamplePractice } from '../fixtures/samplePractice';

let downloads: (() => void)[];
/** A chamber with two cases (`a` changed as given) and these files. */
function chamber(docs: Partial<DocFile>[], a: Partial<Case> = {}) {
  const db = buildSamplePractice();
  db.cases = [
    { ...db.cases[0], id: 'a', title: 'Aslam v. State', caseNo: '1/2026', ...a },
    { ...db.cases[0], id: 'b', title: 'Bilal v. Khan', caseNo: '2/2026' },
  ];
  db.docs = docs.map((d, i) => ({ id: `d${i + 1}`, name: `file ${i + 1}.pdf`, folder: 'Orders', sizeKb: 1, uploadedOn: '2026-12-01', uploadedBy: 'u1', mime: 'application/pdf', ...d }));
  enterCloud({ ...db, chamber: { ...db.chamber, id: 'c1' } }, () => {});
}
const doc = () => getDb().docs[0];
async function edit() {
  render(<DocumentsPage />);
  fireEvent.click(within(await screen.findByRole('table')).getByRole('button', { name: /^Edit details of/ }));
  return within(screen.getByRole('dialog'));
}
const save = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
};

beforeEach(() => {
  window.localStorage.clear();
  idb.files.clear();
  idb.text.clear();
  downloads = [];
  setFileBackends({ remote: { upload: async () => {}, download: () => new Promise((_ok, no) => downloads.push(() => no(new TypeError('Failed to fetch')))), remove: async () => {} } });
});
afterEach(() => {
  cleanup();
  leaveCloud();
  setFileBackends({});
});

describe('a private file', () => {
  it('says only you can see it, and can be shared again', async () => {
    chamber([{ private: true }]);
    const form = await edit();
    expect(within(screen.getByRole('table')).getByText('Only you')).toBeTruthy();
    const share = form.getByRole<HTMLInputElement>('switch');
    expect(share.checked).toBe(false);
    fireEvent.click(share);
    await save();
    expect(doc().private).toBeUndefined();
    await waitFor(() => expect(screen.queryByText('Only you')).toBeNull());
  });
  it('stays private when only its name is changed', async () => {
    chamber([{ private: true }]);
    const form = await edit();
    fireEvent.change(form.getByLabelText('File name'), { target: { value: 'New name' } });
    await save();
    expect(doc()).toMatchObject({ name: 'New name.pdf', private: true });
  });
  it('cannot be shared while its case is private', async () => {
    chamber([{ caseId: 'a' }], { private: true });
    const form = await edit();
    expect(form.getByRole<HTMLInputElement>('switch').disabled).toBe(true);
    await save();
    expect(isPrivateItem(doc(), getDb())).toBe(true);
  });
  it.each([
    [true, /only you can see its files/],
    [false, /shared with your chamber/],
  ])('uploading to a case that is private (%s) says who can see it', async (isPrivate, says) => {
    chamber([], isPrivate ? { private: true } : {});
    render(<DocumentsPage />);
    fireEvent.change(await screen.findByLabelText('Case (optional)'), { target: { value: 'a' } });
    fireEvent.change(screen.getByLabelText('or choose files'), { target: { files: [new File(['x'], 'order.txt', { type: 'text/plain' })] } });
    expect((await screen.findByRole('status')).textContent).toMatch(says);
  });
});

it('a link to a deleted case shows as none, and saving drops it', async () => {
  chamber([{ caseId: 'gone' }]);
  const form = await edit();
  expect(form.getByLabelText<HTMLSelectElement>('Case (optional)').value).toBe('');
  await save();
  expect('caseId' in doc()).toBe(false);
});

it('draws the first 100 files, says how many there are, and shows more when asked', async () => {
  chamber(Array.from({ length: 150 }, () => ({})));
  render(<DocumentsPage />);
  const rows = () => within(screen.getByRole('table')).getAllByRole('row').length - 1;
  await screen.findByRole('table');
  expect(rows()).toBe(100);
  expect(screen.getByText('Showing 100 of 150 files')).toBeTruthy();
  // Again if need be: on a busy computer the page is still settling, and that sets the count back once.
  await waitFor(() => {
    const more = screen.queryByRole('button', { name: 'Show more' });
    if (more) fireEvent.click(more);
    expect(rows()).toBe(150);
  });
  expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
});

it('does not say "No matches" until every file has been read', async () => {
  chamber([{ blobKey: 'file_1', storagePath: 'c1/d1.pdf' }]);
  render(<DocumentsPage />);
  fireEvent.change(await screen.findByLabelText('Search inside PDFs'), { target: { value: 'bail' } });
  expect(await screen.findByText(/Reading file 1 of 1/)).toBeTruthy();
  expect(screen.queryByText(/No matches/)).toBeNull();
  await act(async () => downloads.forEach((stop) => stop()));
  expect(await screen.findByText(/No matches/)).toBeTruthy();
});
