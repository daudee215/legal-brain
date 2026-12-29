import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const t = vi.hoisted(() => ({
  role: 'senior' as 'senior' | 'clerk',
  uploads: [] as string[],
  jobs: [] as { finish: (text: string) => void; cancelled: boolean }[],
}));
vi.mock('../../src/components/shell/RoleProvider', () => ({
  useRole: () => ({ role: t.role, plan: 'chamber', cloud: false, member: { id: 'm1', name: 'Adv. Test', role: t.role } }),
}));
vi.mock('../../src/lib/docText', () => ({ uploadDocument: async (f: File) => (t.uploads.push(f.name), { shared: 'local' }) }));
vi.mock('../../src/lib/scan', async (original) => ({ ...(await original<object>()), imagesToPdf: async () => new Uint8Array([1]), enhancePixels: (d: unknown) => d }));
vi.mock('../../src/lib/ocrRun', () => ({
  startOcr: () => {
    let stop: (e: Error) => void = () => {};
    const job: (typeof t.jobs)[number] = { finish: () => {}, cancelled: false };
    const promise = new Promise<string>((resolve, reject) => {
      job.finish = resolve;
      stop = reject;
    });
    t.jobs.push(job);
    return { promise, cancel: () => ((job.cancelled = true), stop(new Error('cancelled'))) };
  },
}));

import { ScanToPdf } from '../../src/components/docs/ScanToPdf';
import { addDays, formatPk, todayKey } from '../../src/lib/dates';
import { LanguageProvider } from '../../src/lib/i18n';
import { addCase } from '../../src/lib/mutations';
import { getDb } from '../../src/lib/store';
import { loadSamplePractice } from '../fixtures/samplePractice';

const day = (n: number) => addDays(todayKey(), n);
const written = (n: number) => day(n).split('-').reverse().join('-');
const saved: string[] = [];
const closed = vi.fn();

function open(caseId?: string) {
  render(
    <LanguageProvider>
      <ScanToPdf open onClose={closed} caseId={caseId} onSaved={(m) => saved.push(m)} />
    </LanguageProvider>,
  );
}
async function photo() {
  const input = (await screen.findByText('Take photo')).closest('label')!.querySelector('input')!;
  const pages = screen.queryAllByRole('img').length;
  fireEvent.change(input, { target: { files: [new File(['x'], 'page.jpg', { type: 'image/jpeg' })] } });
  await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(pages + 1));
}
async function read(text: string) {
  const n = t.jobs.length;
  fireEvent.click(screen.getByRole('button', { name: 'Read the next date from this photo' }));
  await waitFor(() => expect(t.jobs).toHaveLength(n + 1));
  if (text) {
    t.jobs[n].finish(text);
    await screen.findByText(/Dates found on the page/);
  }
}
const dateBox = () => screen.getByLabelText<HTMLInputElement>('Or type the date');
const nextOf = (id: string) => getDb().cases.find((c) => c.id === id)?.nextHearing?.slice(0, 10);

beforeEach(() => {
  window.localStorage.clear();
  loadSamplePractice({ empty: true });
  t.role = 'senior';
  t.uploads.length = t.jobs.length = saved.length = 0;
  closed.mockClear();
  vi.stubGlobal('createImageBitmap', async () => ({ width: 10, height: 10, close: () => {} }));
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage: () => {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }), putImageData: () => {} })) as never;
  HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) {
    const b = new Blob(['x']);
    b.arrayBuffer = async () => new ArrayBuffer(1);
    cb(b);
  };
});

const suit = () => addCase({ title: 'Aslam v. Akram', caseNo: 'Suit 5/2026', category: 'Civil', courtId: 'cjl', nextHearing: `${day(5)}T09:00:00+05:00` });

describe('scan sheet: a date picked but not set', () => {
  it('asks before saving, and sets it when told to', async () => {
    const c = suit();
    open(c.id);
    await photo();
    await read(`Adjourned to ${written(20)}`);
    fireEvent.click(screen.getByRole('button', { name: 'Save to Documents' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(`You picked ${formatPk(day(20))}, but the next hearing of Aslam v. Akram (Suit 5/2026) has not been changed`);
    expect(t.uploads).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Set the date and save' }));
    await waitFor(() => expect(closed).toHaveBeenCalled());
    expect(nextOf(c.id)).toBe(day(20));
    expect(t.uploads).toHaveLength(1);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatch(/Next hearing of Aslam v\. Akram \(Suit 5\/2026\) set to .* · .*saved/);
  });

  it('saves without it when told to, and does not ask once the date is set', async () => {
    const c = suit();
    open(c.id);
    await photo();
    fireEvent.change(dateBox(), { target: { value: day(20) } });
    fireEvent.click(screen.getByRole('button', { name: 'Save to Documents' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save without the date' }));
    await waitFor(() => expect(closed).toHaveBeenCalledTimes(1));
    expect(nextOf(c.id)).toBe(day(5));

    fireEvent.change(await screen.findByLabelText(/^Case/), { target: { value: c.id } });
    await photo();
    fireEvent.change(dateBox(), { target: { value: day(21) } });
    fireEvent.click(screen.getByRole('button', { name: /^Set next hearing to/ }));
    await waitFor(() => expect(nextOf(c.id)).toBe(day(21)));
    fireEvent.click(screen.getByRole('button', { name: 'Save to Documents' }));
    await waitFor(() => expect(closed).toHaveBeenCalledTimes(2));
  });

  it('says that no case is chosen', async () => {
    suit();
    open();
    await photo();
    fireEvent.change(dateBox(), { target: { value: day(20) } });
    fireEvent.click(screen.getByRole('button', { name: 'Save to Documents' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('no case is chosen');
    expect(screen.queryByRole('button', { name: 'Set the date and save' })).toBeNull();
  });

  it('a clerk who may not change cases is told so, instead of being offered a date that goes nowhere', async () => {
    t.role = 'clerk';
    open(suit().id);
    await photo();
    expect(screen.queryByRole('button', { name: 'Read the next date from this photo' })).toBeNull();
    expect(screen.getByText(/cannot be set from a scan with your access rights/)).toBeInTheDocument();
  });
});

describe('scan sheet: the keyboard', () => {
  it('moves into the sheet, and Escape closes it', async () => {
    open();
    const sheet = await screen.findByRole('dialog');
    expect(sheet).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('Escape does nothing while the scan is being saved', async () => {
    open(suit().id);
    await photo();
    let done: (b: Blob) => void = () => {};
    HTMLCanvasElement.prototype.toBlob = (cb) => void (done = cb as typeof done);
    fireEvent.click(screen.getByRole('button', { name: 'Save to Documents' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled());
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(closed).not.toHaveBeenCalled();
    done(Object.assign(new Blob(['x']), { arrayBuffer: async () => new ArrayBuffer(1) }));
  });
});

describe('scan sheet: which case, which photo', () => {
  it('two cases between the same parties can be told apart', async () => {
    suit();
    addCase({ title: 'Aslam v. Akram', caseNo: 'C.R. 9/2026', category: 'Civil', courtId: 'lhc' });
    const bare = addCase({ title: 'Aslam v. Akram', caseNo: '', category: 'Civil', courtId: 'lhc' });
    open();
    const list = await screen.findByLabelText(/^Case/);
    await waitFor(() => expect(list.querySelectorAll('option')).toHaveLength(4));
    expect([...list.querySelectorAll('option')].slice(1).map((o) => o.textContent)).toEqual([
      'Aslam v. Akram (Suit 5/2026)',
      'Aslam v. Akram (C.R. 9/2026)',
      `Aslam v. Akram (LHC · ${bare.fileNo})`,
    ]);
  });

  it("shows the case's present next hearing beside the button", async () => {
    open(suit().id);
    await photo();
    expect(screen.getByText(`Next hearing now: ${formatPk(day(5))}`)).toBeInTheDocument();
  });

  it('a date read from a photo goes when the photo is removed; a typed one stays', async () => {
    open(suit().id);
    await photo();
    await read(`Adjourned to ${written(20)}`);
    expect(dateBox().value).toBe(day(20));
    fireEvent.click(screen.getByRole('button', { name: 'Remove page 1' }));
    await photo();
    expect(dateBox().value).toBe('');
    fireEvent.change(dateBox(), { target: { value: day(30) } });
    await photo();
    fireEvent.click(screen.getByRole('button', { name: 'Remove page 1' }));
    expect(dateBox().value).toBe(day(30));
  });

  it('removing another photo leaves the date, its suggestions and the reading alone', async () => {
    open(suit().id);
    await photo();
    await photo();
    await read(`Adjourned to ${written(20)}`);
    fireEvent.click(screen.getByRole('button', { name: 'Remove page 2' }));
    expect(dateBox().value).toBe(day(20));
    expect(screen.getByText(/Dates found on the page/)).toBeInTheDocument();
    // so saving still asks about it
    fireEvent.click(screen.getByRole('button', { name: 'Save to Documents' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('has not been changed');

    await photo();
    await read('');
    fireEvent.click(screen.getByRole('button', { name: 'Remove page 2' }));
    expect(t.jobs[1].cancelled).toBe(false);
  });

  it('the page chosen for reading stays the same photo when one before it is removed', async () => {
    open(suit().id);
    await photo();
    await photo();
    await photo();
    const pages = () => screen.getByLabelText<HTMLSelectElement>('Read from');
    fireEvent.change(pages(), { target: { value: '1' } });
    await read(`Adjourned to ${written(20)}`);
    fireEvent.click(screen.getByRole('button', { name: 'Remove page 1' }));
    expect(pages().value).toBe('0');
    expect(dateBox().value).toBe(day(20));
    fireEvent.click(screen.getByRole('button', { name: 'Remove page 1' }));
    expect(dateBox().value).toBe('');
  });

  it('a page with no date on it does not wipe a typed date', async () => {
    open(suit().id);
    await photo();
    fireEvent.change(dateBox(), { target: { value: day(30) } });
    await read('');
    t.jobs[0].finish('Nothing to see here');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Read the next date from this photo' })).toBeInTheDocument());
    expect(dateBox().value).toBe(day(30));
  });

  it('removing the photo while it is being read stops the reading', async () => {
    open(suit().id);
    await photo();
    await read('');
    fireEvent.click(screen.getByRole('button', { name: 'Remove page 1' }));
    expect(t.jobs[0].cancelled).toBe(true);
    await photo();
    expect(screen.getByRole('button', { name: 'Read the next date from this photo' })).toBeInTheDocument();
    expect(dateBox().value).toBe('');
    expect(screen.queryByText(/Could not read the page/)).toBeNull();
  });
});
