import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PDFDocument } from 'pdf-lib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const t = vi.hoisted(() => ({ cloud: true, storagePath: undefined as string | undefined, built: [] as { annexure?: string }[][] }));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: 'senior', plan: 'chamber', cloud: t.cloud, member: { id: 'm1', name: 'Adv. Test', role: 'senior' } }),
}));
vi.mock('../../src/lib/paperBook', async (original) => ({
  ...(await original<object>()),
  buildPaperBook: async (b: { items: { annexure?: string }[] }) => (t.built.push(b.items), new Uint8Array([1])),
  savePaperBookToCase: async () => ({ id: 'd1', name: 'x.pdf', storagePath: t.storagePath }),
}));

import { PaperBookBuilder } from '../../src/components/docs/PaperBookBuilder';
import { loadSamplePractice } from '../fixtures/samplePractice';

beforeEach(() => {
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
  t.cloud = true;
  t.storagePath = undefined;
  t.built.length = 0;
});
afterEach(cleanup);

async function pdf(name: string, locked = false): Promise<File> {
  const doc = await PDFDocument.create();
  doc.addPage();
  if (locked) doc.context.trailerInfo.Encrypt = doc.context.register(doc.context.obj({ Filter: 'Standard', V: 1, R: 2 }));
  const bytes = await doc.save();
  const f = new File([bytes as BlobPart], name, { type: 'application/pdf' });
  // jsdom's File cannot hand its bytes back.
  f.arrayBuffer = async () => bytes.slice().buffer;
  return f;
}
async function add(...files: File[]) {
  render(<PaperBookBuilder />);
  fireEvent.change(await screen.findByLabelText(/choose PDFs/), { target: { files } });
}

describe('Paper book builder', () => {
  it('refuses protected PDFs, naming each, and keeps the rest', async () => {
    await add(await pdf('petition.pdf'), await pdf('statement.pdf', true), await pdf('order.pdf', true));
    await screen.findByText(/“statement.pdf” is a protected PDF.*“order.pdf” is a protected PDF/);
    expect(screen.getByLabelText<HTMLInputElement>('Description of document 1').value).toBe('Main petition');
    expect(screen.queryByLabelText('Description of document 2')).toBeNull();
  });
  it('letters go on from a typed one, and two typed the same are pointed out', async () => {
    await add(await pdf('p.pdf'), await pdf('a.pdf'), await pdf('b.pdf'), await pdf('c.pdf'));
    fireEvent.change(await screen.findByLabelText('Annexure letter for document 2'), { target: { value: 'a' } });
    fireEvent.click(screen.getByRole('button', { name: /Build & download/ }));
    await waitFor(() => expect(t.built).toHaveLength(1));
    expect(t.built[0].map((i) => i.annexure)).toEqual([undefined, 'A', 'B', 'C']);
    expect(screen.queryByText(/More than one annexure/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Annexure letter for document 4'), { target: { value: 'A' } });
    expect(screen.getByText(/More than one annexure is marked A/)).toBeTruthy();
  });
  it('says so when the saved book has not been uploaded yet', async () => {
    await add(await pdf('p.pdf'));
    const save = async () => fireEvent.click(await screen.findByRole('button', { name: /Save to case documents/ }));
    await save();
    await screen.findByText(/Saved on this device/);
    t.storagePath = 'ch/x.pdf';
    await save();
    await screen.findByText('Saved to Documents › Pleadings');
    t.storagePath = undefined;
    t.cloud = false;
    cleanup();
    await add(await pdf('p.pdf'));
    await save();
    await screen.findByText('Saved to Documents › Pleadings');
  });
});
