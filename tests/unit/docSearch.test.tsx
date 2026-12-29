/** Searching inside PDFs, and what the upload badge and file messages say. */
import { act, fireEvent, render, screen } from '@testing-library/react';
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
/** A pretend PDF: its text is its content. */
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: 'x' },
  getDocument: ({ data }: { data: Uint8Array }) => ({
    promise: Promise.resolve({ numPages: 1, getPage: async () => ({ getTextContent: async () => ({ items: [{ str: new TextDecoder().decode(data), transform: [0, 0, 0, 0, 0, 0] }] }), cleanup: () => {} }) }),
    destroy: async () => {},
  }),
}));

import { samplePractice as seed } from '../fixtures/samplePractice';
import { DocSearchStatus, UploadBadge, useDocFile, useDocSearch } from '../../src/components/docs/DocFiles';
import { setFileBackends, shareDocument, tooBigMessage } from '../../src/lib/cloud/storage';
import { searchDocs, setDocText } from '../../src/lib/docText';
import { LanguageProvider } from '../../src/lib/i18n';
import { enterCloud, leaveCloud } from '../../src/lib/store';
import type { DocFile } from '../../src/types';

let n = 0;
const doc = (over: Partial<DocFile> = {}): DocFile => {
  const id = `s${++n}`;
  return { id, name: `${id}.pdf`, folder: 'Orders', sizeKb: 1, uploadedOn: '2026-12-01', uploadedBy: 'u2', blobKey: `file_${id}`, storagePath: `c1/${id}.pdf`, mime: 'application/pdf', ...over };
};
const pdf = (s: string) => Object.assign(new Blob([s], { type: 'application/pdf' }), { arrayBuffer: async () => new TextEncoder().encode(s).buffer });
/** Every download waits until it is let go. */
let downloads: { path: string; go: (text?: string) => void }[];
const upload = vi.fn(async () => {});
const inChamber = (docs: DocFile[]) => enterCloud({ ...structuredClone(seed), chamber: { ...seed.chamber, id: 'c1' }, docs }, () => {});
const wait = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers();
  window.localStorage.clear();
  idb.files.clear();
  idb.text.clear();
  downloads = [];
  upload.mockReset().mockResolvedValue(undefined);
  setFileBackends({
    remote: {
      upload,
      download: (path) => new Promise((ok, no) => downloads.push({ path, go: (s) => (s === undefined ? no(new TypeError('Failed to fetch')) : ok(pdf(s))) })),
      remove: async () => {},
    },
  });
});
afterEach(() => {
  leaveCloud();
  setFileBackends({});
  vi.useRealTimers();
});

describe('searchDocs', () => {
  it('a second search waits for a file the first one is still fetching, instead of saying it has no match', async () => {
    const d = doc();
    inChamber([d]);
    const first = searchDocs([d], '48', { fetchMissing: true });
    await vi.advanceTimersByTimeAsync(0);
    let hits: unknown[] | null = null;
    const second = searchDocs([d], '489-F', { fetchMissing: true }).then((h) => (hits = h));
    await vi.advanceTimersByTimeAsync(50);
    expect(hits).toBeNull();
    downloads[0].go('cheque under section 489-F PPC');
    await Promise.all([first, second]);
    expect(hits).toHaveLength(1);
    expect(downloads).toHaveLength(1);
  });

  it('tries a file again that could not be fetched', async () => {
    const d = doc();
    inChamber([d]);
    const lost = searchDocs([d], 'bail', { fetchMissing: true });
    await vi.advanceTimersByTimeAsync(0);
    downloads[0].go();
    expect(await lost).toEqual([]);
    const again = searchDocs([d], 'bail', { fetchMissing: true });
    await vi.advanceTimersByTimeAsync(0);
    downloads[1].go('bail granted');
    expect(await again).toHaveLength(1);
  });
});

function Page({ docs, q }: { docs: DocFile[]; q: string }) {
  const search = useDocSearch(docs.filter(() => true), q); // a new list on every render, as on the page
  return (
    <>
      <p>found: {search.hits ? search.hits.map((h) => h.doc.id).join(' ') : 'nothing asked'}</p>
      <DocSearchStatus search={search} />
    </>
  );
}

describe('useDocSearch', () => {
  it('shows what this device has at once, then each fetched file, and stops when the page closes', async () => {
    const docs = [doc(), doc(), doc()];
    inChamber(docs);
    await setDocText(docs[1].blobKey!, ['stay order']);
    const r = render(<Page docs={docs} q="stay" />);
    await wait(300);
    expect(screen.getByText(`found: ${docs[1].id}`)).toBeInTheDocument();
    expect(screen.getByText(/Reading file 1 of 2/)).toBeInTheDocument();
    downloads[0].go('stay extended');
    await wait(10);
    expect(screen.getByText(`found: ${docs[0].id} ${docs[1].id}`)).toBeInTheDocument();
    expect(screen.getByText(/Reading file 2 of 2/)).toBeInTheDocument();
    r.unmount();
    downloads[1].go('nothing');
    await wait(1000);
    expect(downloads).toHaveLength(2);
  });

  it('asks before fetching a lot', async () => {
    const docs = [doc({ size: 15 * 1024 * 1024 }), doc({ size: 15 * 1024 * 1024 })];
    inChamber(docs);
    render(<Page docs={docs} q="stay" />);
    await wait(5000);
    expect(downloads).toHaveLength(0);
    expect(screen.getByText(/2 files are not on this device yet.*about 30 MB/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Search them too' }));
    await wait(300);
    expect(downloads).toHaveLength(1);
  });
});

describe('upload badge and file messages', () => {
  const inUrdu = () => window.localStorage.setItem('lb.lang', 'ur');
  let open: (d: DocFile) => Promise<void>;
  const said: string[] = [];
  function File({ d }: { d: DocFile }) {
    open = useDocFile({ show: (m) => void said.push(m) }).open;
    return <UploadBadge doc={d} />;
  }
  const show = (d: DocFile) => render(<LanguageProvider><File d={d} /></LanguageProvider>);

  it('are in Urdu when the app is', async () => {
    inUrdu();
    const d = doc({ storagePath: undefined });
    inChamber([d]);
    upload.mockRejectedValue(new TypeError('Failed to fetch'));
    show(d);
    await wait();
    expect(screen.getByText('ابھی اپ لوڈ نہیں ہوئی')).toBeInTheDocument();
    await act(async () => void (await shareDocument(d, pdf('x'))));
    expect(screen.getByText(/دوبارہ کوشش ہوگی/)).toBeInTheDocument();
    vi.spyOn(window, 'open').mockReturnValue(null);
    await act(() => open(d));
    expect(said.at(-1)).toBe('یہ فائل ابھی چیمبر میں اپ لوڈ نہیں ہوئی');
    expect(tooBigMessage({ name: 'Record.pdf', size: 30 * 1024 * 1024 })).toMatch(/Record\.pdf.*30 MB.*زیادہ سے زیادہ/);
  });

  it('a refused upload says why and offers another try, with no promise to retry', async () => {
    const d = doc({ storagePath: undefined });
    inChamber([d]);
    idb.files.set(d.blobKey!, pdf('x'));
    upload.mockRejectedValueOnce(Object.assign(new Error('new row violates row-level security policy'), { statusCode: '403' }));
    show(d);
    await act(async () => void (await shareDocument(d, pdf('x'))));
    expect(screen.getByText(/not allowed to upload/)).toBeInTheDocument();
    expect(screen.queryByText(/will retry/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait(10);
    expect(upload).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/not allowed/)).toBeNull();
  });
});
