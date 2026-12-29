'use client';

import { BookMarked, ExternalLink, Landmark, Loader2, Pencil, Trash2, Upload } from 'lucide-react';
import { attempt, Field, FormModal } from '../../../components/ui/Modal';
import { updateBook } from '../../../lib/mutations';
import type { Book } from '../../../types';
import { useRef, useState } from 'react';
import { useLang } from '../../../lib/i18n';
import { hasFile, UploadBadge, useDocFile } from '../../../components/docs/DocFiles';
import { Contribute } from '../../../components/library/Contribute';
import { SharedLibrary } from '../../../components/library/SharedLibrary';
import { RoleGate } from '../../../components/shell/RoleGate';
import { useRole } from '../../../components/shell/RoleProvider';
import { btn, EmptyState, inputCls, Notice, PageHeader } from '../../../components/ui';
import { Loading } from '../../../components/ui/Loading';
import { useToast } from '../../../components/ui/Toast';
import { tooBigMessage } from '../../../lib/cloud/storage';
import { todayKey, formatDate } from '../../../lib/dates';
import { BOOK_FOLDER, isPdf, removeDocument, uploadDocument } from '../../../lib/docText';
import { snapshot, type Snapshot } from '../../../lib/repo';
import { searchItems } from '../../../lib/search';
import { privateReady, uid, updateDb } from '../../../lib/store';
import { useData } from '../../../lib/useData';

const SPINES = ['bg-night', 'bg-bronze', 'bg-[#5b3b22]', 'bg-[#2f3b2a]'];

function LibraryPageBody({ db }: { db: Snapshot }) {
  const { member, cloud } = useRole();
  // In a cloud chamber the shelf (and its PDFs) lives in this person's own private store, once it is reachable.
  const shelfPrivate = cloud && privateReady();
  const toast = useToast();
  const { t } = useLang();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState<Book | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const { open } = useDocFile(toast);
  const books = searchItems(
    db.books.filter((b) => b.ownerId === db.me.id),
    q,
    (b) => [b.title, b.author],
  );

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setErr('');
    const problems: string[] = [];
    let added = 0;
    let pending = 0;
    for (const f of Array.from(files)) {
      if (!isPdf(f)) {
        problems.push(t('library.notPdf', { name: f.name }, `${f.name} is not a PDF.`));
        continue;
      }
      const big = tooBigMessage(f);
      if (big) {
        problems.push(big);
        continue;
      }
      setBusy(t('library.adding', { name: f.name }, `Adding ${f.name}…`));
      try {
        const { doc, pages, shared } = await uploadDocument(f, { folder: BOOK_FOLDER, uploadedBy: member.id, private: shelfPrivate }, (p) => setBusy(t('library.addingPct', { name: f.name, pct: Math.round(p * 100) }, `Adding ${f.name} · ${Math.round(p * 100)}%`)));
        updateDb((d) => {
          d.books.unshift({
            id: uid('book'),
            title: f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim(),
            author: '',
            ownerId: d.me.id,
            pages,
            addedOn: todayKey(),
            docId: doc.id,
          });
        });
        added++;
        if (shared === 'pending') pending++;
      } catch (e) {
        problems.push(e instanceof Error ? e.message : t('library.couldNotAdd', { name: f.name }, `Could not add ${f.name}.`));
      }
    }
    setBusy(null);
    if (input.current) input.current.value = '';
    setErr(problems.join(' '));
    if (added)
      toast.show(
        pending
          ? t('library.addedPending', { n: pending })
          : added === 1
            ? t('library.addedOne', undefined, '1 book added to your shelf')
            : t('library.addedMany', { n: added }, `${added} books added to your shelf`),
      );
  }

  async function remove(id: string) {
    const b = db.books.find((x) => x.id === id);
    if (!b || !window.confirm(t('library.confirmRemove', { title: b.title }, `Remove "${b.title}" from your shelf? The PDF will be deleted.`))) return;
    const doc = b.docId ? db.docs.find((d) => d.id === b.docId) : undefined;
    updateDb((d) => {
      d.books = d.books.filter((x) => x.id !== id);
    });
    if (doc) await removeDocument(doc);
    toast.show(t('library.removed', undefined, 'Book removed'));
  }

  return (
    <RoleGate action="library">
      <PageHeader
        title={t('library.title', undefined, 'Law Books')}
        subtitle={t('library.subtitle', undefined, 'A shared library of free official law for everyone, and your own private shelf of books you own.')}
      />
      {/* On a phone the shelf is far below the shared library: one tap to either section. */}
      <nav aria-label={t('library.jump.aria', undefined, 'Go to a section')} className="-mt-2 mb-6">
        <ul className="inline-flex gap-1 rounded-xl border border-line bg-paper p-1 text-sm">
          <li>
            <a href="#shared-library" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-2 font-medium hover:bg-line/50 focus-visible:outline-2 focus-visible:outline-bronze">
              <Landmark className="h-4 w-4 text-bronze" aria-hidden />
              {t('library.shared.title', undefined, 'Shared library')}
            </a>
          </li>
          <li>
            <a href="#my-shelf" className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 py-2 font-medium hover:bg-line/50 focus-visible:outline-2 focus-visible:outline-bronze">
              <BookMarked className="h-4 w-4 text-bronze" aria-hidden />
              {t('library.shelf.title', undefined, 'My shelf')}
            </a>
          </li>
        </ul>
      </nav>
      <div id="shared-library" className="scroll-mt-24">
        <SharedLibrary />
        <Contribute enabled={cloud} onToast={(m) => toast.show(m)} />
      </div>
      <section id="my-shelf" aria-labelledby="my-shelf-h" className="scroll-mt-24">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BookMarked className="h-5 w-5 text-bronze" aria-hidden />
            <h2 id="my-shelf-h" className="text-xl font-semibold tracking-tight">
              {t('library.shelf.title', undefined, 'My shelf')}
            </h2>
          </div>
          <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => void upload(e.target.files)} />
          <button className={btn.bronze} disabled={!!busy} onClick={() => input.current?.click()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} {t('library.upload', undefined, 'Upload a book (PDF)')}
          </button>
        </div>
        <Notice>
          {t('library.noticeA', undefined, "Law books are copyrighted, so each lawyer's shelf is ")}
          <strong>{t('library.noticeStrong', undefined, 'private to them')}</strong>
          {t('library.noticeB', undefined, ' — only books you own and upload. Pages of a book are searchable when its text can be read; scanned books are stored but not searchable yet.')}
          {shelfPrivate && <span className="mt-1 block">{t('library.privateStore')}</span>}
        </Notice>
        {busy && <p className="mb-4 text-sm text-ink-soft" role="status">{busy}</p>}
        {err && (
          <p className="mb-4 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">
            {err}
          </p>
        )}
        <input className={`${inputCls} mb-6 sm:max-w-md`} placeholder={t('library.searchPlaceholder', undefined, 'Search your books…')} aria-label={t('library.searchAria', undefined, 'Search books')} value={q} onChange={(e) => setQ(e.target.value)} />
        {books.length === 0 ? (
          <EmptyState
            title={t('library.emptyTitle', undefined, 'No books found')}
            body={t('library.emptyBody', undefined, 'Upload a PDF of a law book you own and it appears on your shelf.')}
          />
        ) : (
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
            {books.map((b, i) => {
              const doc = b.docId ? db.docs.find((d) => d.id === b.docId) : undefined;
              const openable = !!doc && hasFile(doc);
              return (
                <div key={b.id} className="group">
                  <button
                    type="button"
                    disabled={!openable}
                    onClick={() => doc && void open(doc)}
                    className={`${SPINES[i % SPINES.length]} relative flex aspect-[3/4] w-full flex-col justify-between rounded-l-sm rounded-r-xl p-4 text-start text-ivory shadow-lg transition enabled:hover:-translate-y-1 enabled:hover:shadow-2xl`}
                    aria-label={openable ? t('library.openAria', { title: b.title }, `Open ${b.title}`) : b.title}
                  >
                    <span className="absolute inset-y-0 start-2 w-px bg-white/20" />
                    <BookMarked className="h-5 w-5 text-bronze-soft" />
                    <p className="font-serif text-base font-semibold leading-snug text-ivory">{b.title.replace(' (my copy)', '')}</p>
                  </button>
                  <div className="mt-2 flex items-start justify-between gap-2">
                    <p className="text-xs text-ink-soft">
                      {b.author ? `${b.author} · ` : ''}
                      {b.pages ? t('library.pagesDot', { n: b.pages.toLocaleString() }, `${b.pages.toLocaleString()} pages · `) : ''}
                      {t('library.addedOn', { date: formatDate(b.addedOn) }, `added ${formatDate(b.addedOn)}`)}{' '}
                      {doc && <UploadBadge doc={doc} />}
                    </p>
                    <span className="flex shrink-0 gap-1 opacity-70 transition group-hover:opacity-100">
                      {openable && doc && (
                        <button type="button" className="rounded p-1 hover:bg-line/50" aria-label={t('library.openAria', { title: b.title }, `Open ${b.title}`)} onClick={() => void open(doc)}>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        className="rounded p-1 hover:bg-line/50"
                        aria-label={t('edit.book.editAria', { title: b.title }, `Edit details of ${b.title}`)}
                        title={t('edit.edit', undefined, 'Edit')}
                        onClick={() => setEditing(b)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" className="rounded p-1 hover:bg-danger/10 hover:text-danger" aria-label={t('library.removeAria', { title: b.title }, `Remove ${b.title}`)} onClick={() => void remove(b.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
      {editing && (
        <BookEditModal
          book={editing}
          onClose={() => setEditing(null)}
          onDone={(m) => {
            setEditing(null);
            toast.show(m);
          }}
        />
      )}
      {toast.node}
    </RoleGate>
  );
}

/** Correct a book's title, author or page count. The PDF on the shelf is not touched. */
function BookEditModal({ book, onClose, onDone }: { book: Book; onClose: () => void; onDone: (m: string) => void }) {
  const { t } = useLang();
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author);
  const [pages, setPages] = useState(book.pages ? String(book.pages) : '');
  const [err, setErr] = useState('');
  return (
    <FormModal
      title={t('edit.book.title', undefined, 'Edit book details')}
      onClose={onClose}
      error={err}
      onSubmit={() =>
        attempt(
          () => updateBook(book.id, { title, author, pages: pages.trim() ? Number(pages) : 0 }),
          setErr,
          () => onDone(t('edit.book.saved', undefined, 'Book details saved')),
        )
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('edit.book.name', undefined, 'Title')} className="sm:col-span-2">
          <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t('edit.book.author', undefined, 'Author / publisher')}>
          <input className={inputCls} value={author} onChange={(e) => setAuthor(e.target.value)} />
        </Field>
        <Field label={t('edit.book.pages', undefined, 'Pages')}>
          <input className={inputCls} inputMode="numeric" value={pages} onChange={(e) => setPages(e.target.value)} />
        </Field>
      </div>
    </FormModal>
  );
}

export default function LibraryPage() {
  const db = useData(() => snapshot());
  if (!db) return <Loading />;
  return <LibraryPageBody db={db} />;
}
